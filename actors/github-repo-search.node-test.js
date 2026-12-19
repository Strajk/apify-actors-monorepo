import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { searchGithubRepos, validateInput, rateLimitDelay } from './_utils/github-search.js'

const repo = (id, stars = 1) => ({ id, stargazers_count: stars, owner: { login: `owner` }, name: `repo-${id}`, html_url: `https://github.com/owner/repo-${id}`, created_at: `2026-01-01T00:00:00Z` })
const response = (items, total = items.length, extra = {}) => Response.json({ items, total_count: total, incomplete_results: false, ...extra })
const limited = headers => Response.json({ message: `API rate limit exceeded` }, { status: 403, headers })
const collect = () => {
  const records = []
  return { records, pushData: async batch => records.push(...batch) }
}

test(`input defaults, normalization and validation`, () => {
  assert.deepEqual(validateInput().queries, [`meteor`])
  assert.deepEqual(validateInput({ queries: [` foo `, `foo`, `bar`] }).queries, [`foo`, `bar`])
  for (const queries of [[], ``, [1], [` `]]) assert.throws(() => validateInput({ queries }))
  assert.throws(() => validateInput({ token: `` }))
  assert.throws(() => validateInput({ debug: `true` }))
})

test(`localhost REST integration: sorting, auth, pagination and fields`, async () => {
  const requests = []
  const server = createServer((req, res) => {
    requests.push({ url: new URL(req.url, `http://localhost`), auth: req.headers.authorization })
    res.setHeader(`Content-Type`, `application/json`)
    res.end(JSON.stringify({ total_count: 101, incomplete_results: false, items: requests.length === 1 ? Array.from({ length: 100 }, (_, i) => repo(i + 1)) : [repo(101)] }))
  })
  await new Promise(resolve => server.listen(0, `127.0.0.1`, resolve))
  try {
    const output = collect()
    const summary = await searchGithubRepos(`foo language:js`, {
      ...output, token: `test-token`,
      fetch: (url, options) => fetch(`http://127.0.0.1:${server.address().port}${url.pathname}${url.search}`, options),
    })
    assert.deepEqual(summary, { saved: 101, complete: true })
    assert.equal(requests[0].url.searchParams.get(`sort`), `stars`)
    assert.equal(requests[0].url.searchParams.get(`order`), `desc`)
    assert.equal(requests[1].url.searchParams.get(`page`), `2`)
    assert.equal(requests[0].auth, `Bearer test-token`)
    assert.equal(output.records[0].owner, `owner`)
    assert.equal(output.records[0].created_at, `2026-01-01T00:00:00Z`)
  } finally { await new Promise(resolve => server.close(resolve)) }
})

test(`overlapping star ranges retrieve >1,000 results without duplicates`, async () => {
  const output = collect(), queries = []
  await searchGithubRepos(`foo`, {
    ...output,
    fetch: async url => {
      const q = url.searchParams.get(`q`), page = Number(url.searchParams.get(`page`))
      queries.push(q)
      if (q === `foo`) return response(Array.from({ length: 100 }, (_, i) => repo((page - 1) * 100 + i + 1, 20 - page)), 1100)
      assert.equal(q, `foo stars:<=10`)
      return response([repo(1000, 10), ...Array.from({ length: 100 }, (_, i) => repo(1001 + i, 9))], 101)
    },
  })
  assert.equal(output.records.length, 1100)
  assert.equal(new Set(output.records.map(r => r.id)).size, 1100)
  assert.equal(queries.length, 11)
})

test(`crowded zero-star bucket terminates and reports truncation`, async () => {
  const warnings = [], output = collect()
  const summary = await searchGithubRepos(`foo`, {
    ...output, warning: text => warnings.push(text),
    fetch: async url => response(Array.from({ length: 100 }, (_, i) => repo(Number(url.searchParams.get(`page`)) * 100 + i, 0)), 2000),
  })
  assert.equal(summary.complete, false)
  assert.equal(summary.saved, 1000)
  assert.match(warnings[0], /1,000-result cap/)
})

test(`crowded nonzero bucket moves to lower stars without looping`, async () => {
  const output = collect(), queries = []
  const summary = await searchGithubRepos(`foo`, {
    ...output,
    fetch: async url => {
      const q = url.searchParams.get(`q`); queries.push(q)
      if (q.endsWith(`<=4`)) return response([repo(2000, 4)])
      return response(Array.from({ length: 100 }, (_, i) => repo(Number(url.searchParams.get(`page`)) * 100 + i, 5)), 2000)
    },
  })
  assert.equal(summary.complete, false)
  assert.equal(queries.length, 21)
  assert.equal(output.records.length, 1001)
})

test(`rate-limit recovery retries the exact same page, preserving prior pages`, async () => {
  const output = collect(), pages = [], delays = []
  let failed = false
  await searchGithubRepos(`foo`, {
    ...output, now: () => 100_000, sleep: async delay => delays.push(delay),
    fetch: async url => {
      const page = Number(url.searchParams.get(`page`)); pages.push(page)
      if (page === 2 && !failed) { failed = true; return limited({ 'x-ratelimit-reset': `110` }) }
      return response(page === 1 ? Array.from({ length: 100 }, (_, i) => repo(i)) : [repo(101)], 101)
    },
  })
  assert.deepEqual(pages, [1, 2, 2])
  assert.deepEqual(delays, [11_000])
  assert.equal(output.records.length, 101)
})

test(`first-page 429 recovers using Retry-After`, async () => {
  const output = collect(), delays = []; let calls = 0
  await searchGithubRepos(`foo`, {
    ...output, sleep: async ms => delays.push(ms),
    fetch: async () => ++calls === 1 ? Response.json({ message: `slow down` }, { status: 429, headers: { 'retry-after': `2` } }) : response([repo(1)]),
  })
  assert.deepEqual(delays, [3000]); assert.equal(calls, 2)
})

test(`authentication and permission failures stop without retrying`, async () => {
  for (const status of [401, 403]) {
    let calls = 0
    await assert.rejects(searchGithubRepos(`foo`, {
      ...collect(), fetch: async () => { calls++; return Response.json({ message: `Forbidden` }, { status }) },
      sleep: async () => assert.fail(`must not wait`),
    }), new RegExp(String(status)))
    assert.equal(calls, 1)
  }
})

test(`rate-limit retries are bounded and missing headers have a fallback`, async () => {
  const delays = []; let calls = 0
  await assert.rejects(searchGithubRepos(`foo`, {
    ...collect(), maxRateLimitRetries: 2, sleep: async ms => delays.push(ms),
    fetch: async () => { calls++; return limited({}) },
  }), /403/)
  assert.equal(calls, 3); assert.deepEqual(delays, [66_000, 66_000])
  assert.equal(rateLimitDelay(new Headers({ 'retry-after': new Date(105_000).toUTCString() }), 100_000), 6000)
})

test(`empty, incomplete and malformed responses are handled explicitly`, async () => {
  assert.deepEqual(await searchGithubRepos(`foo`, { ...collect(), fetch: async () => response([]) }), { saved: 0, complete: true })
  assert.equal((await searchGithubRepos(`foo`, { ...collect(), fetch: async () => response([], 10) })).complete, false)
  assert.equal((await searchGithubRepos(`foo`, { ...collect(), fetch: async () => response([repo(1)], 1, { incomplete_results: true }) })).complete, false)
  await assert.rejects(searchGithubRepos(`foo`, { ...collect(), fetch: async () => Response.json({}) }), /Invalid/)
})

test(`shared IDs deduplicate across queries and duplicate items within a page`, async () => {
  const seen = new Set(), output = collect()
  for (const q of [`foo`, `bar`]) await searchGithubRepos(q, { ...output, seen, fetch: async () => response([repo(1), repo(1)]) })
  assert.equal(output.records.length, 1)
})

test(`storage failures propagate without marking data saved`, async () => {
  const seen = new Set()
  await assert.rejects(searchGithubRepos(`foo`, { seen, fetch: async () => response([repo(1)]), pushData: async () => { throw Error(`storage failed`) } }), /storage failed/)
  assert.equal(seen.size, 0)
})

test(`generated actor builds and runs offline; authentication failures stop the crawl`, async () => {
  const { mkdtempSync, realpathSync, mkdirSync, cpSync, symlinkSync, writeFileSync, readFileSync, readdirSync, rmSync } = await import(`node:fs`)
  const { tmpdir } = await import(`node:os`)
  const { resolve, join } = await import(`node:path`)
  const { fileURLToPath } = await import(`node:url`)
  const { execFileSync, spawnSync } = await import(`node:child_process`)
  const root = fileURLToPath(new URL(`../`, import.meta.url))
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `github-search-test-`)))
  try {
    for (const folder of [`actors/_utils`, `packages/bundler/lib`]) mkdirSync(join(dir, folder), { recursive: true })
    for (const file of [`actors/github-repo-search.ts`, `actors/_utils/github-search.js`, `actors/package.json`, `packages/bundler/index.js`, `packages/bundler/lib/deps.js`, `tsconfig.json`]) {
      cpSync(resolve(root, file), join(dir, file))
    }
    for (const folder of [`actors`, `packages/bundler`]) symlinkSync(resolve(root, folder, `node_modules`), join(dir, folder, `node_modules`), `dir`)
    execFileSync(process.execPath, [join(dir, `packages/bundler/index.js`), `--glob=${join(dir, `actors/github-repo-search.ts`)}`], { cwd: dir })
    const dist = join(dir, `actors-dist/github-repo-search`)
    assert.deepEqual(JSON.parse(readFileSync(join(dist, `package.json`))).dependencies, { apify: `^3.7.2`, crawlee: `^3.18.2` })
    symlinkSync(resolve(root, `actors/node_modules`), join(dist, `node_modules`), `dir`)
    const preload = join(dir, `mock-github.mjs`)
    writeFileSync(preload, `
      let calls = 0
      globalThis.fetch = async url => {
        if (new URL(url).hostname !== 'api.github.com') throw Error('Unexpected external request')
        if (process.env.CHECK_AUTH_FAILURE === 'true') {
          if (++calls > 1) throw Error('Continued after authentication failure')
          return Response.json({ message: 'Bad credentials' }, { status: 401 })
        }
        return Response.json({ total_count: 1, incomplete_results: false, items: [{ id: 1, name: 'fixture', owner: { login: 'owner' }, html_url: 'https://github.com/owner/fixture', stargazers_count: 10 }] })
      }
    `)
    for (const failure of [false, true]) {
      const storage = join(dir, failure ? `failure` : `success`)
      const kv = join(storage, `key_value_stores/default`)
      mkdirSync(kv, { recursive: true })
      writeFileSync(join(kv, `INPUT.json`), JSON.stringify({ queries: [`foo`, `bar`], token: `mock-token` }))
      const run = spawnSync(process.execPath, [`--import`, preload, join(dist, `main.js`)], {
        cwd: dist, encoding: `utf8`, timeout: 20_000,
        env: { PATH: process.env.PATH, HOME: process.env.HOME, CRAWLEE_STORAGE_DIR: storage, APIFY_LOCAL_STORAGE_DIR: storage, CHECK_AUTH_FAILURE: String(failure) },
      })
      const output = run.stdout + run.stderr
      assert.equal(run.error, undefined, output)
      if (failure) {
        assert.notEqual(run.status, 0, output)
        assert.match(output, /401/)
        assert.doesNotMatch(output, /Searching GitHub: bar/)
      } else {
        assert.equal(run.status, 0, output)
        assert.deepEqual(JSON.parse(readFileSync(join(kv, `SEARCH_SUMMARY.json`))), [
          { query: `foo`, saved: 1, complete: true }, { query: `bar`, saved: 0, complete: true },
        ])
        assert.equal(readdirSync(join(storage, `datasets/default`)).filter(f => /^\d+\.json$/.test(f)).length, 1)
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
