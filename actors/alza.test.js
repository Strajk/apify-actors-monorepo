const assertDataset = require(`./test-support/dataset.cjs`)
const fs = require(`node:fs`)
const path = require(`node:path`)
const vm = require(`node:vm`)
const { transformSync } = require(require.resolve(`@swc/core`, { paths: [path.join(__dirname, `../packages/bundler`)] }))

jest.mock(`filenamify`, () => value => value)
jest.mock(`crawlee`, () => ({}))
jest.mock(`dotenv`, () => ({ config: () => {} }))
const { parsePrice } = require(`./_utils/common.js`)

async function actor (input = {}) {
  const save = jest.fn(async () => {})
  const setValue = jest.fn(async () => {})
  const addRequests = jest.fn(async () => {})
  let main, options, initial
  class HttpCrawler {
    constructor (config) { options = config }
    addRequests = addRequests
    async run (requests) { initial = requests }
  }
  const mocks = {
    apify: { Actor: { main: callback => { main = callback }, getInput: async () => input, getValue: async () => ({ ids: [`already-saved`] }), setValue, on: () => {}, createProxyConfiguration: async value => value } },
    crawlee: { HttpCrawler },
    './_utils/common.js': { init: async () => {}, save, parsePrice, niceCrawlerOptions: {} },
  }
  const module = { exports: {} }
  const { code } = transformSync(fs.readFileSync(path.join(__dirname, `alza.ts`), `utf8`), { jsc: { parser: { syntax: `typescript` }, target: `es2022` }, module: { type: `commonjs` } })
  vm.runInNewContext(code, { module, exports: module.exports, URL, require: id => {
    if (!(id in mocks)) throw new Error(`Unexpected actor dependency: ${id}`)
    return mocks[id]
  }, console })
  await main()
  return { ...module.exports, save, addRequests, options, initial,
    run: (json, userData = { label: `PRODUCTS`, categoryId: 18842920, page: 1, forced: true }) => options.requestHandler({ json, request: { url: `https://www.alza.cz/api`, userData } }),
  }
}
const fixture = () => JSON.parse(fs.readFileSync(path.join(__dirname, `fixtures/alza/products.json`), `utf8`))

test(`mobile requests use app headers, POST filters and country-specific origins`, async () => {
  const a = await actor({ country: `SK`, startUrls: [`https://www.alza.sk/notebooky/18842920.htm`] })
  expect(a.initial[0]).toMatchObject({ method: `POST`, url: `https://www.alza.sk/services/restservice.svc/v2/products?categoryId=18842920&country=SK` })
  expect(a.initial[0].headers[`user-agent`]).toContain(`okhttp/`)
  expect(JSON.parse(a.initial[0].payload).filterParameters).toMatchObject({ id: 18842920, page: 1, orderBy: 5 })
  const got = {}
  a.options.preNavigationHooks[0]({}, got)
  expect(got.useHeaderGenerator).toBe(false)
})

test(`API listing saves priced products, queues 25-item pages and deduplicates overlaps`, async () => {
  const a = await actor()
  const json = fixture()
  await a.run(json)
  const products = a.save.mock.calls[0][0]
  assertDataset(`alza`, products)
  expect(products.find(p => p.pid === `13436021`)).toMatchObject({ currentPrice: 8990, originalPrice: 10990, currency: `CZK` })
  expect(products.find(p => p.pid === `13105563`).currentPrice).toBe(36117)
  expect(products.every(p => p.currentPrice > 0 && p.name && p.url)).toBe(true)
  expect(a.addRequests.mock.calls[1][0]).toHaveLength(173)
  expect(JSON.parse(a.addRequests.mock.calls[1][0][172].payload).filterParameters.page).toBe(174)
  a.save.mockClear()
  await a.run(json, { label: `PRODUCTS`, page: 2 })
  expect(a.save.mock.calls[0][0]).toHaveLength(0)
})

test(`coupon prices exclude membership offers and use the per-piece numeric price`, async () => {
  const { productFromApi } = await actor()
  const item = { ...fixture().data[0], price: `od 442,-`, priceNoCurrency: 465.4, cprice: null }
  expect(productFromApi(item, `CZ`).currentPrice).toBe(465)
  expect(productFromApi({ ...item, cashBackItems: [{ type: 2, price: `399,-` }] }, `CZ`)).toMatchObject({ currentPrice: 399, originalPrice: 465 })
  expect(productFromApi({ ...item, cashBackItems: [{ type: 4, price: `399,-` }] }, `CZ`).currentPrice).toBe(465)
  expect(productFromApi({ ...item, priceNoCurrency: 448.9, avail: `Na sklade u dodávateľa` }, `SK`)).toMatchObject({ currentPrice: 448.9, currency: `EUR`, inStock: true })
  expect(productFromApi({ ...item, price: null }, `CZ`)).toBeNull()
})

test(`variant group prices come from detail and keep the group identity`, async () => {
  const a = await actor()
  const item = { ...fixture().data[0], variant_type: 1 }
  await a.run({ total: 1, data: [item] })
  const detail = a.addRequests.mock.calls[2][0][0]
  expect(detail.url).toContain(`/api/router/legacy/catalog/product/${item.id}`)
  await a.run({ data: { ...item, id: 999, priceNoCurrency: 203, price: `203 Kč`, cprice: `239 Kč` } }, detail.userData)
  expect(a.save.mock.calls[1][0][0]).toMatchObject({ pid: String(item.id), url: item.url, currentPrice: 203, originalPrice: 239 })
})

test(`category discovery follows target IDs, separates sections and preserves related categories`, async () => {
  const a = await actor({ mode: `FULL` })
  expect(a.initial[0].url).toContain(`/v1/floors`)
  const entries = [{ cat_type: `CATEGORY`, type: `sub`, id: 999, self: { href: `/api/catalog/v1/homePage/categories/123`, appLink: `navigationHomePageSection` } }, { cat_type: `ACTION`, self: { href: `/v1/category/456` } }]
  expect(a.childCategories({ data: entries })).toEqual([{ id: 123, section: true, related: false }])
  await expect(a.run({ err: 1 })).rejects.toThrow(`Alza API error`)
  await expect(a.run({ data: [] })).rejects.toThrow(`Invalid Alza listing`)
  await expect(actor({ country: `DE` })).rejects.toThrow(`unsupported country`)
  expect(() => a.categoryIdFromUrl(`https://www.alza.sk/c/123.htm`, `CZ`)).toThrow(`match country`)
})
