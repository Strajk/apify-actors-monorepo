const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const root = path.resolve(__dirname, '..')
const swc = require(require.resolve('@swc/core', { paths: [path.join(root, 'packages/bundler')] }))
function loadCommon () {
  const queries = []
  const logs = []
  class Client {
    async connect () {}
    async query (sql) {
      queries.push(sql)
      if (sql.includes('information_schema')) return { rows: [{ table_name: 'products' }, { table_name: 'prices' }] }
      return { rowCount: sql.includes('DO UPDATE') ? 1 : 0 }
    }
  }
  const mocks = {
    os: { platform: () => 'linux' }, pg: { Client }, 'pg-connection-string': () => ({}),
    dotenv: { config () {} }, 'find-config': () => undefined,
    '@elastic/elasticsearch': {}, filenamify: x => x, crawlee: { Dataset: { async pushData () {} } },
    '@crawlee/memory-storage': {},
  }
  const module = { exports: {} }
  const process = { env: { PG_CONNECTION_STRING_NORMALIZED: 'mock', PG_DATA_TABLE: 'products', PG_DATA_PRICE_TABLE: 'prices', APIFY_DONT_STORE_IN_DATASET: 'true' }, execArgv: [] }
  const source = fs.readFileSync(path.join(root, 'actors/_utils/common.js'), 'utf8')
  const code = swc.transformSync(source, { module: { type: 'commonjs' } }).code
  vm.runInNewContext(code, { module, exports: module.exports, require: id => id in mocks ? mocks[id] : require(id), process, console: { log (...args) { logs.push(args) }, warn () {}, error () {} } })
  return { api: module.exports, queries, logs }
}
test('input environment configuration never logs credential values', () => {
  const { api, logs } = loadCommon()
  api.parseEnvFromInput({ PG_CONNECTION_STRING_NORMALIZED: 'sentinel-secret', debug: true })
  assert.ok(!JSON.stringify(logs).includes('sentinel-secret'))
  assert.ok(JSON.stringify(logs).includes('PG_CONNECTION_STRING_NORMALIZED'))
})

const product = { pid: '123', name: 'Bike', url: 'https://example.com', currentPrice: 100, currency: 'CZK' }
test('save updates product metadata but preserves existing price rows', async () => {
  const { api, queries } = loadCommon()
  await api.init({ actorNameOverride: 'test' }, {})
  await api.save({ ...product, other: { brand: "O'Brien" } })
  assert.ok(queries[1].includes(`{"brand":"O''Brien"}`))
  assert.match(queries[1], /ON CONFLICT \(shop, pid\) DO UPDATE/)
  assert.ok(queries[1].includes('COALESCE(EXCLUDED.other, product.other)'))
  assert.match(queries[2], /ON CONFLICT DO NOTHING/)
})
test('save without request deduplicates product batches', async () => {
  const { api, queries } = loadCommon()
  await api.init({ actorNameOverride: 'test' }, {})
  await api.save([product, { ...product, name: 'Duplicate' }, { ...product, pid: '456' }])
  assert.doesNotMatch(queries[1], /Duplicate/)
  for (const sql of [queries[1], queries[2]]) {
    assert.deepEqual(sql.match(/'test', '\d+'/g), ["'test', '123'", "'test', '456'"])
  }
})
