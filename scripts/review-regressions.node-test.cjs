const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { execFileSync } = require('node:child_process')
const root = path.resolve(__dirname, '..')
const swc = require(require.resolve('@swc/core', { paths: [path.join(root, 'packages/bundler')] }))
const deps = require('../packages/bundler/lib/deps')
function loadCommon (queryWrite = sql => ({ rowCount: sql.includes('DO UPDATE') ? 1 : 0 })) {
  const queries = []
  const logs = []
  const warnings = []
  const errors = []
  class Client {
    async connect () {}
    async query (sql) {
      queries.push(sql)
      if (sql.includes('information_schema')) return { rows: [{ table_name: 'products' }, { table_name: 'prices' }] }
      return queryWrite(sql)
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
  vm.runInNewContext(code, {
    module, exports: module.exports, require: id => id in mocks ? mocks[id] : require(id), process,
    console: {
      log: (...args) => logs.push(args), warn: (...args) => warnings.push(args), error: (...args) => errors.push(args),
    },
  })
  return { api: module.exports, queries, logs, warnings, errors }
}
test('input environment configuration never logs credential values', () => {
  const { api, logs } = loadCommon()
  api.parseEnvFromInput({ PG_CONNECTION_STRING_NORMALIZED: 'sentinel-secret', debug: true })
  assert.ok(!JSON.stringify(logs).includes('sentinel-secret'))
  assert.ok(JSON.stringify(logs).includes('PG_CONNECTION_STRING_NORMALIZED'))
})

const tracked = new Set(execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0'))
for (const entry of tracked) {
  if (!/^actors\/[^/]+\.ts$/.test(entry)) continue
  test(`${entry} has tracked local runtime dependencies`, () => {
    for (const local of deps(path.join(root, entry), root).localDeps) {
      assert.ok(tracked.has(local), `Untracked runtime module: ${local}`)
    }
  })
}

test('documented checks have versioned tests and fixtures', () => {
  for (const file of [
    'actors/_utils/runtime.node-test.js',
    'actors/fixtures/canyon/gravel-list.html',
    'actors/fixtures/canyon/ultimate.html',
    'actors-classic/bikero-cz-py/utils.py',
    'actors-classic/bikero-cz-py/test_scraper.py',
    'actors-classic/bikero-cz-py/fixtures/supplier-stock.html',
  ]) assert.ok(tracked.has(file), `Untracked verification asset: ${file}`)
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

test('normalized writes recognize PostgreSQL unique violations by code and continue to prices', async () => {
  const { api, warnings, queries } = loadCommon(sql => {
    if (sql.includes('"products"')) throw Object.assign(new Error('driver message'), { code: '23505' })
    return { rowCount: 0 }
  })
  await api.init({ actorNameOverride: 'test' }, {})
  await api.save(product)
  assert.deepEqual(warnings, [['[save] PostgreSQL unique constraint violation (data)']])
  assert.match(queries.at(-1), /INSERT INTO public\."prices"/)
})

for (const [kind, table] of [['data', 'products'], ['price', 'prices']]) {
  test(`normalized ${kind} write failures are logged without SQL or driver details`, async () => {
    const failure = new Error('private driver detail')
    const { api, errors, queries } = loadCommon(sql => {
      if (sql.includes(`"${table}"`)) throw failure
      return { rowCount: 1 }
    })
    await api.init({ actorNameOverride: 'test' }, {})
    await assert.rejects(api.save({ ...product, name: 'private SQL value' }), err => err === failure)
    assert.deepEqual(errors, [[`[save] PostgreSQL write failed (${kind})`]])
    assert.match(queries.at(-1), new RegExp(`INSERT INTO public\\."${table}"`))
  })
}

for (const sourcePath of ['actors/bike-24.ts', 'actors-dist/bike-24/main.js']) {
  test(`${sourcePath} bootstrap forwards proxy session and credentials`, async () => {
    const source = fs.readFileSync(path.join(root, sourcePath), 'utf8') + '\nexports.testUnblock = unblock;'
    let launchOptions, proxySession
    const browser = {
      async newContext () { return { async addCookies () {}, async newPage () { return { async route () {}, async goto () {}, context () { return { async cookies () { return [] } } } } } } },
      async close () {},
    }
    const mocks = {
      apify: { Actor: { main () {} } },
      crawlee: { createCheerioRouter: () => ({ addHandler () {} }), utils: { async sleep () {} } },
      playwright: { firefox: { async launch (options) { launchOptions = options; return browser } } },
      '@crawlee/core': {}, './_utils/common.js': {},
    }
    const module = { exports: {} }
    vm.runInNewContext(swc.transformSync(source, { jsc: { parser: { syntax: 'typescript' }, target: 'es2022' }, module: { type: 'commonjs' } }).code,
      { module, exports: module.exports, require: id => id in mocks ? mocks[id] : require(id), console })
    await module.exports.testUnblock({ id: 'session-123' }, { async newUrl (id) { proxySession = id; return 'http://user:p%40ss@proxy.example:8000' } })
    assert.equal(proxySession, 'session-123')
    assert.equal(launchOptions.proxy.server, 'http://proxy.example:8000')
    assert.equal(launchOptions.proxy.username, 'user')
    assert.equal(launchOptions.proxy.password, 'p@ss')
  })
}
