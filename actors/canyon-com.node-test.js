import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { load } from 'cheerio'
import { Configuration, log } from 'crawlee'
import { MemoryStorage } from '@crawlee/memory-storage'
import { validateCanyonInput, canyonUrl, listingUrl, discoverLinks, parseAmount, parseProduct, parseComponents, componentsUrl, createCanyonCrawler } from './_utils/canyon.js'

const base = `https://www.canyon.com/en-cz/`
const productUrl = `${base}road-bikes/race/4369.html`
const fixture = name => readFileSync(new URL(`./fixtures/canyon/${name}`, import.meta.url), `utf8`)
const product = (id, extra = ``) => `<h1>Bike ${id}</h1><div class="productDescription__priceSale">1.234,50 EUR</div>${extra}`
const component = (name, value, detail = ``) => `<li class="allComponents__sectionSpecListItem"><div class="allComponents__sectionSpecListItemTitle">${name}</div><ul><li>${value}</li>${detail ? `<li>${detail}</li>` : ``}</ul></li>`

function config () {
  const configuration = new Configuration({ persistStorage: false })
  configuration.useStorageClient(new MemoryStorage({ persistStorage: false }))
  return configuration
}

async function withServer (handler, callback) {
  const server = createServer(handler)
  await new Promise(resolve => server.listen(0, `127.0.0.1`, resolve))
  try { await callback(`http://127.0.0.1:${server.address().port}/en-cz/`) }
  finally { await new Promise(resolve => server.close(resolve)) }
}

log.setLevel(log.LEVELS.ERROR)

test(`input validates modes, locale, limits and seed URLs`, () => {
  assert.equal(validateCanyonInput().mode, `FULL`)
  assert.equal(validateCanyonInput({ mode: `TEST_LIST` }).baseUrl, base)
  assert.deepEqual(validateCanyonInput({ mode: `TEST_ITEM`, urls: [productUrl+`?color=red`] }).urls, [productUrl])
  for (const input of [null, [], { mode: `BAD` }, { mode: `TEST_ITEM` }, { baseUrl: `http://localhost/en-cz/` }, { maxRequests: 0 }, { debug: `true` }, { urls: [1] }, { urls: [`https://evil.test/road-bikes/`] }, { urls: [`${base}gear/`] }, { mode: `TEST_LIST`, urls: [productUrl] }]) assert.throws(() => validateCanyonInput(input))
})

test(`URL discovery confines locale and bikes, deduplicates variants`, () => {
  const $ = load(`<a href="${productUrl}?color=red">bike</a><a href="${productUrl}?color=blue">bike</a><a href="/en-cz/gravel-bikes/">category</a><a href="/en-de/gravel-bikes/">wrong locale</a><a href="/en-cz/gear/">gear</a><a href="https://evil.test/en-cz/gravel-bikes/">foreign</a>`)
  assert.deepEqual(discoverLinks($, base), { products: [productUrl], categories: [base+`gravel-bikes/`] })
  assert.equal(canyonUrl(`javascript:alert(1)`, base), null)
  assert.equal(new URL(listingUrl(base+`gravel-bikes/`, 24)).searchParams.get(`start`), `24`)
  assert.match(componentsUrl(base, `4369`), /en_CZ\/Product-IncludeComponents\?pid=4369/)
})

test(`current Canyon listing fixture discovers 21 unique bikes`, () => {
  assert.equal(discoverLinks(load(fixture(`gravel-list.html`)), base).products.length, 21)
})

test(`current ProductGroup markup produces price, stock and all components`, () => {
  const item = parseProduct(load(fixture(`ultimate.html`)), productUrl)
  assert.equal(item.pid, `4369`)
  assert.equal(item.name, `Ultimate CF 8 Di2`)
  assert.equal(item.currentPrice, 101199)
  assert.equal(item.currency, `CZK`)
  assert.equal(item.inStock, true)
  assert.ok(item.components.length > 20)
  assert.equal(item.components.find(c => c.name === `Frame`).value, `Canyon Ultimate CF`)
  assert.ok(item.components.find(c => c.name === `Fork`).details.some(detail => /12x100/.test(detail)))
  assert.ok(item.components.some(c => c.name === `Front Wheel`))
  assert.ok(item.components.some(c => c.name === `Rear Wheel`))
})

test(`price parsing supports grouping and decimals without inventing absent values`, () => {
  for (const [raw, value] of [[`101.199 CZK`, 101199], [`1.234,50 EUR`, 1234.5], [`1,234.50 USD`, 1234.5], [`1234.50`, 1234.5], [`1 234,50 Kč`, 1234.5], [`0 EUR`, 0], [``, null], [`Unknown`, null], [null, null]]) assert.equal(parseAmount(raw), value, raw)
})

test(`schema arrays, graphs and unknown availability remain safe`, () => {
  const $ = load(`<h1>Bike</h1><script type="application/ld+json">broken</script><script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': `Product`, image: [`image.jpg`], offers: { '@type': `Offer`, price: `99.50`, priceCurrency: `EUR`, availability: `https://schema.org/OutOfStock` }, additionalProperty: [{ name: `Custom part`, value: `Preserved` }] }] })}</script>`)
  const item = parseProduct($, productUrl)
  assert.equal(item.currentPrice, 99.5); assert.equal(item.inStock, false)
  assert.deepEqual(item.components, [{ name: `Custom part`, value: `Preserved`, details: [] }])
  assert.equal(parseProduct(load(`<h1>Bike</h1>`), productUrl).inStock, null)
  assert.throws(() => parseProduct(load(`<h1>Not product</h1>`), base), /Not a Canyon/)
})

test(`distinct and repeated components and unknown labels survive`, () => {
  const $ = load(component(`Shift-/ Brake Lever`, `Front lever`) + component(`Shift-/ Brake Lever`, `Rear lever`) + component(`Mystery`, `Part`) + component(`Mystery`, `Part`) + component(``, `ignored`))
  assert.equal(parseComponents($).length, 4)
})

test(`FULL crawl discovers, paginates past promo/short pages and saves each product once`, async () => {
  const records = [], requests = []
  await withServer((req, res) => {
    requests.push(req.url); res.setHeader(`Content-Type`, `text/html`)
    const url = new URL(req.url, `http://localhost`)
    if (url.pathname === `/en-cz/`) return res.end(`<a href="/en-cz/road-bikes/">Road</a><a href="/en-cz/gravel-bikes/">Gravel</a>`)
    if (url.pathname.endsWith(`.html`)) return res.end(product(url.pathname.match(/(\d+)\.html/)[1], component(`Frame`, `Carbon`)))
    const start = Number(url.searchParams.get(`start`))
    res.end(start === 0 ? `<div>Promo</div><a href="/en-cz/road-bikes/1.html?color=red">One</a>` : start === 24 ? `<a href="/en-cz/road-bikes/1.html?color=blue">One</a><a href="/en-cz/road-bikes/2.html">Two</a>` : ``)
  }, async baseUrl => {
    const { run } = createCanyonCrawler({ baseUrl }, { configuration: config(), pushData: item => records.push(item) })
    assert.deepEqual(await run(), { products: 2, failedRequests: 0, complete: true })
  })
  assert.equal(records.length, 2)
  assert.ok(requests.some(url => url.includes(`start=48`)))
})

test(`FULL category seeds paginate even without category or self links`, async () => {
  const records = [], requests = []
  await withServer((req, res) => {
    requests.push(req.url); res.setHeader(`Content-Type`, `text/html`)
    const url = new URL(req.url, `http://localhost`)
    if (url.pathname.endsWith(`.html`)) return res.end(product(url.pathname.match(/(\d+)\.html/)[1], component(`Frame`, `Carbon`)))
    const start = Number(url.searchParams.get(`start`) ?? 0)
    res.end(start === 0 ? `<a href="/en-cz/road-bikes/1.html">One</a>` : start === 24 ? `<a href="/en-cz/road-bikes/2.html">Two</a>` : ``)
  }, async baseUrl => {
    const { run } = createCanyonCrawler({ baseUrl, mode: `FULL`, urls: [baseUrl + `road-bikes/`] }, { configuration: config(), pushData: item => records.push(item) })
    assert.deepEqual(await run(), { products: 2, failedRequests: 0, complete: true })
  })
  assert.deepEqual(records.map(item => item.pid).sort(), [`1`, `2`])
  assert.ok(requests.some(url => url.includes(`start=24`)))
  assert.ok(requests.some(url => url.includes(`start=48`)))
})

test(`TEST_ITEM fetches missing components using the selected locale`, async () => {
  const records = [], requests = []
  await withServer((req, res) => {
    requests.push(req.url); res.setHeader(`Content-Type`, `text/html`)
    res.end(req.url.includes(`IncludeComponents`) ? component(`Fork`, `Fork model`, `Travel: 120 mm`) : product(1))
  }, async baseUrl => {
    const { run } = createCanyonCrawler({ baseUrl, mode: `TEST_ITEM`, urls: [baseUrl+`road-bikes/1.html`] }, { configuration: config(), pushData: item => records.push(item) })
    assert.equal((await run()).products, 1)
  })
  assert.match(requests[1], /en_CZ\/Product-IncludeComponents\?pid=1/)
  assert.equal(records[0].components[0].value, `Fork model`)
})

test(`TEST_LIST stops ignored pagination and reports truncation`, async () => {
  await withServer((req, res) => { res.setHeader(`Content-Type`, `text/html`); res.end(req.url.includes(`.html`) ? product(1, component(`Frame`, `Carbon`)) : `<a href="/en-cz/road-bikes/1.html">One</a>`) }, async baseUrl => {
    const { run } = createCanyonCrawler({ baseUrl, mode: `TEST_LIST`, urls: [baseUrl+`road-bikes/`] }, { configuration: config(), pushData: async () => {} })
    assert.equal((await run()).complete, false)
  })
})

test(`request cap reports an incomplete crawl`, async () => {
  await withServer((req, res) => { res.setHeader(`Content-Type`, `text/html`); res.end(`<a href="/en-cz/road-bikes/2.html">Two</a>`+product(1, component(`Frame`, `Carbon`))) }, async baseUrl => {
    const { run } = createCanyonCrawler({ baseUrl, mode: `TEST_ITEM`, urls: [baseUrl+`road-bikes/1.html`, baseUrl+`road-bikes/2.html`], maxRequests: 1 }, { configuration: config(), pushData: async () => {} })
    assert.equal((await run()).complete, false)
  })
})

test(`HTTP and parsing failures fail the run instead of silently succeeding`, async () => {
  for (const html of [`<div>No product name</div>`, `blocked`]) {
    await withServer((req, res) => { res.setHeader(`Content-Type`, `text/html`); res.statusCode = html === `blocked` ? 403 : 200; res.end(html) }, async baseUrl => {
      const crawl = createCanyonCrawler({ baseUrl, mode: `TEST_ITEM`, urls: [baseUrl+`road-bikes/1.html`] }, { configuration: config(), pushData: async () => {}, fetchComponents: false })
      await assert.rejects(crawl.run())
      assert.equal(crawl.summary.complete, false)
    })
  }
})

test(`actor generates a runnable distribution with its component parser`, async () => {
  const { mkdtempSync, realpathSync, mkdirSync, cpSync, symlinkSync, readFileSync, existsSync, rmSync } = await import(`node:fs`)
  const { tmpdir } = await import(`node:os`)
  const { resolve, join } = await import(`node:path`)
  const { fileURLToPath } = await import(`node:url`)
  const { execFileSync } = await import(`node:child_process`)
  const root = fileURLToPath(new URL(`../`, import.meta.url))
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `canyon-build-test-`)))
  try {
    for (const folder of [`actors/_utils`, `packages/bundler/lib`]) mkdirSync(join(dir, folder), { recursive: true })
    for (const file of [`actors/canyon-com.ts`, `actors/_utils/canyon.js`, `packages/bundler/index.js`, `packages/bundler/lib/deps.js`, `tsconfig.json`]) cpSync(resolve(root, file), join(dir, file))
    for (const folder of [`actors`, `packages/bundler`]) symlinkSync(resolve(root, folder, `node_modules`), join(dir, folder, `node_modules`), `dir`)
    execFileSync(process.execPath, [join(dir, `packages/bundler/index.js`), `--glob=${join(dir, `actors/canyon-com.ts`)}`], { cwd: dir })
    const dist = join(dir, `actors-dist/canyon-com`)
    const pkg = JSON.parse(readFileSync(join(dist, `package.json`)))
    assert.equal(pkg.dependencies.apify, `^3.7.2`)
    assert.equal(pkg.dependencies.crawlee, `^3.18.2`)
    assert.ok(pkg.dependencies.cheerio)
    assert.ok(existsSync(join(dist, `_utils/canyon.js`)))
    const schema = JSON.parse(readFileSync(join(dist, `INPUT_SCHEMA.json`)))
    assert.equal(schema.properties.maxRequests.type, `number`)
    assert.equal(schema.properties.mode.default, `FULL`)
    const columns = JSON.parse(readFileSync(join(dist, `.actor/actor.json`))).storages.dataset.views.overview.display.columns
    assert.equal(columns.find(column => column.field === `currentPrice`).format, `number`)
    assert.equal(columns.find(column => column.field === `components`).format, `array`)
    execFileSync(process.execPath, [`--check`, join(dist, `main.js`)])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})


test(`structured product names exclude promotional heading badges`, () => {
  const $ = load(`<h1>Grail CF 7<span>New</span></h1><script type="application/ld+json">{"@type":"ProductGroup","name":"Grail CF 7"}</script>`)
  assert.equal(parseProduct($, productUrl).name, `Grail CF 7`)
})
