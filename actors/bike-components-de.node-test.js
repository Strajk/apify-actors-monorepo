import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { load } from 'cheerio'
import { parsePrice } from './_utils/common.js'
import assertDataset from './test-support/dataset.cjs'

const dist = new URL(`../actors-dist/bike-components-de/`, import.meta.url)
const source = readFileSync(new URL(`main.js`, dist), `utf8`).replace(/^import .*$/gm, ``)
const input = JSON.parse(readFileSync(new URL(`INPUT_SCHEMA.json`, dist)))
const base = `https://www.bike-components.com/en-eu/c/`
const sample = base + `brands/100-1204`

function page (number, next = false) {
  const pid = String(100 + number)
  const item = {
    name: `Test gloves`, url: `/en-eu/p/gloves-42?productId=${pid}`,
    offers: next
      ? { priceCurrency: `EUR`, lowPrice: `19.99`, highPrice: `24.99`, availability: `https://schema.org/InStock` }
      : { priceCurrency: `EUR`, price: `0.00`, availability: `https://schema.org/OutOfStock` },
  }
  const mainEntity = { '@type': `ItemList`, itemListElement: [{ item }] }
  return `<article data-testid="product-item" id="product-${pid}">
    ${next ? `<div data-testid="product-card-lowest-prior-price"><span class="line-through">€21.99</span></div>` : ``}
    </article>
    <script type="application/ld+json">{"@type":"Organization"}</script>
    <script type="application/ld+json">${JSON.stringify({ '@graph': [{ mainEntity }] })}</script>
    <span aria-current="page" data-testid="paginationButton-${number}"></span>
    <button data-testid="paginationButton-nextPage" ${next ? `` : `disabled`}></button>`
}

async function run (settings, pages, requestsFailed = 0) {
  let main
  const queue = []
  const rows = []
  const database = []
  const Actor = {
    main: fn => { main = fn },
    getInput: async () => settings,
    pushData: async batch => rows.push(...batch),
  }
  class PlaywrightCrawler {
    constructor ({ requestHandler, launchContext }) {
      assert.equal(launchContext.launcher, firefox)
      this.handler = requestHandler
    }
    async addRequests (urls) { queue.push(...urls) }
    async run (urls) {
      await this.addRequests(urls)
      for (const url of queue) {
        assert.ok(Object.hasOwn(pages, url), `Unexpected request: ${url}`)
        const page = pages[url]
        const response = { status: () => typeof page === `number` ? page : 200 }
        await this.handler({ request: { url }, parseWithCheerio: async () => load(page), crawler: this, response })
      }
      return { requestsFailed }
    }
  }
  const firefox = {}
  vm.runInNewContext(source, {
    Actor, PlaywrightCrawler, firefox, parsePrice, URL, init: async () => {}, save: async batch => database.push(...batch),
  })
  await main()
  return { rows, queue, database }
}

test(`a blocked catalog request reports the HTTP error before parsing the page`, async () => {
  await assert.rejects(run({}, { [sample]: 403 }), /Catalog returned HTTP 403/)
})

test(`prefilled sample paginates variants and preserves the eight public fields`, async () => {
  assert.equal(input.properties.mode.prefill, `TEST`)
  const { rows } = await run({ mode: input.properties.mode.prefill }, {
    [sample]: page(1, true), [sample + `?page=2`]: page(2),
  })
  assertDataset(`bike-components-de`, rows)
  assert.deepEqual({ ...rows[0] }, {
    pid: `101`, name: `Test gloves`, url: `https://www.bike-components.com/en-eu/p/gloves-42?productId=101`,
    img: null, inStock: true, currentPrice: 19.99, originalPrice: 21.99, currency: `EUR`,
  })
  assert.equal(rows.length, 2)
  assert.equal(rows[1].pid, `102`)
  assert.equal(rows[1].inStock, false)
  assert.equal(rows[1].currentPrice, 0)
  assert.equal(rows[1].originalPrice, null)
})

test(`FULL deduplicates brand links and accepts explicitly empty brands`, async () => {
  const { rows, queue } = await run({ mode: `FULL` }, {
    [base + `brands-965`]: `<main>
      <a href="/en-eu/c/brands/100-1204"></a><a href="/en-eu/c/brands/100-1204"></a>
      <a href="/en-eu/c/brands/empty-42"></a><a href="/en-eu/p/not-a-brand"></a></main>`,
    [sample]: page(1),
    [base + `brands/empty-42`]: `<div data-testid="product-list-empty-state"></div>`,
  })
  assert.equal(queue.length, 3)
  assert.equal(rows.length, 1)
})

test(`unexpected HTML, incomplete results and repeated pages cannot silently succeed`, async () => {
  await assert.rejects(run({ mode: `FULL` }, { [base + `brands-965`]: `<main></main>` }), /brand directory/)
  await assert.rejects(run({}, { [sample]: `<main>Try later</main>` }), /Missing.*product list/)
  await assert.rejects(run({}, { [sample]: page(1).replace(`product-item`, `changed`) }), /Incomplete/)
  await assert.rejects(run({}, { [sample]: page(1, true), [sample + `?page=2`]: page(1) }), /Expected page 2/)
  await assert.rejects(run({}, { [sample]: page(1) }, 1), /catalog requests failed/)
  await assert.rejects(run({ mode: `INVALID` }, {}), /TEST or FULL/)
})

test(`existing database-only tasks keep their destination and the connection string is secret`, async () => {
  assert.equal(input.properties.PG_CONNECTION_STRING_NORMALIZED.isSecret, true)
  const { rows, database } = await run({
    PG_CONNECTION_STRING_NORMALIZED: `mock`, PG_DATA_TABLE: `products`, PG_DATA_PRICE_TABLE: `prices`,
    APIFY_DONT_STORE_IN_DATASET: true,
  }, { [sample]: page(1) })
  assert.equal(rows.length, 0)
  assert.equal(database[0].pid, `101`)
})
