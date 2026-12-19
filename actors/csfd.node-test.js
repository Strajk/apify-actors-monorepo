import assertDataset from './test-support/dataset.cjs'
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { test } from "node:test"
import vm from "node:vm"
import { load } from "cheerio"

const require = createRequire(new URL(`../packages/bundler/index.js`, import.meta.url))
const { transformSync } = require(`@swc/core`)
const source = readFileSync(new URL(`./csfd.ts`, import.meta.url), `utf8`)
const { code } = transformSync(source, { jsc: { parser: { syntax: `typescript` } }, module: { type: `commonjs` } })

async function harness (input = null) {
  let main, options, seeds
  const queued = [], saved = []
  const mocks = {
    apify: { Actor: { main: fn => { main = fn }, getInput: async () => input, pushData: async row => saved.push(row) } },
    crawlee: {
      CheerioCrawler: class {
        constructor (config) { options = config }
        async run (requests) { seeds = requests }
      },
    },
  }
  vm.runInNewContext(code, { URL, exports: {}, require: id => mocks[id] })
  await main()
  return {
    options, seeds, queued, saved,
    run: (request, html) => options.requestHandler({
      request, $: load(html), crawler: { addRequests: async requests => queued.push(...requests) },
    }),
  }
}

const chart = `https://www.csfd.cz/zebricky/filmy/nejlepsi/`
const movieURL = `https://www.csfd.cz/film/1/`
const list = `<div class="box-more-bar-charts">
  ${[20, 40, 60, 80].map(i => `<a href="?from=${i}">next</a>`).join(``)}
</div><div class="article-content-toplist">
  <a class="film-title-name" href="https://example.invalid/film/">external</a>
  ${[1, 2, 3, 4, 5, 6].map(i => `<a class="film-title-name" href="/film/${i}/">film</a>`).join(``)}
  <a class="film-title-name" href="/film/1/#duplicate">film 1 again</a>
</div>`

test(`default TEST mode caps requests and queues only unique ČSFD links`, async () => {
  const h = await harness()
  assert.equal(h.options.maxRequestsPerCrawl, 24)
  assert.equal(h.seeds[0].url, chart)
  await h.run({ ...h.seeds[0] }, list)
  assert.equal(h.queued.filter(r => r.label === `LIST`).length, 3)
  assert.deepEqual(h.queued.filter(r => r.label === `MOVIE`).map(r => r.url),
    [1, 2, 3, 4, 5].map(i => `https://www.csfd.cz/film/${i}/`))

  h.queued.length = 0
  await h.run({ url: chart + `?from=20`, label: `LIST` }, list)
  assert.equal(h.queued.length, 5)
  assert.ok(h.queued.every(r => r.label === `MOVIE`))
})

test(`FULL mode does not apply the TEST limits`, async () => {
  const h = await harness({ mode: `FULL` })
  await h.run({ url: chart, label: `LIST` }, list)
  assert.equal(h.queued.length, 10)
  assert.equal(h.options.maxRequestsPerCrawl, undefined)
  await assert.rejects(harness({ mode: `invalid` }), /mode must be TEST or FULL/)
})

const html = data => `<div class="main-movie"><script type="application/ld+json">${JSON.stringify(data)}</script></div>`

test(`writes typed movie details and leaves absent optional details unknown`, async () => {
  const h = await harness()
  await h.run({ url: movieURL, label: `MOVIE` }, html({
    name: `Example`, dateCreated: `2001-08-03`, duration: `PT1H37M`,
    aggregateRating: { ratingValue: `94.5`, ratingCount: `1200` },
    director: { name: `Director` }, actor: [{ name: `Cast member` }],
  }))
  const row = JSON.parse(JSON.stringify(h.saved[0]))
  assert.deepEqual(row, {
    url: movieURL, name: `Example`, year: 2001, duration: 97,
    ratingValue: 94.5, ratingCount: 1200, image: null,
    directors: [`Director`], actors: [`Cast member`],
  })
  await h.run({ url: movieURL, label: `MOVIE` }, html({ name: `Second` }))
  assertDataset(`csfd`, h.saved)
  assert.equal(h.saved[1].ratingValue, null)
  assert.equal(h.saved[1].year, null)
  await assert.rejects(h.run({ url: movieURL, label: `MOVIE` }, `<h1>Unrecognized page</h1>`), /Missing movie metadata/)
  assert.equal(h.saved.length, 2)
})
