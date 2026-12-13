import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { Configuration, log } from 'crawlee'
import { MemoryStorage } from '@crawlee/memory-storage'
import { normalizeUrl, validateSmartInput, extractContent, createSmartCrawler } from './_utils/smart-content.js'

log.setLevel(log.LEVELS.ERROR)
const paragraph = 'This article explains how a practical content crawler extracts useful information from public HTML pages. It preserves readable text and metadata while discarding menus, scripts, and other irrelevant page elements. '
const article = (extra = '') => `<html><head><title>Readable article</title><meta property="og:type" content="article"><meta name="author" content="Test Author">${extra}</head><body><nav>Menu noise</nav><article><h1>Readable article</h1>${Array.from({ length: 5 }, () => `<p>${paragraph}</p>`).join('')}</article></body></html>`
const config = () => { const c = new Configuration({ persistStorage: false }); c.useStorageClient(new MemoryStorage({ persistStorage: false })); return c }
async function server (handler, run) {
  const s = createServer(handler); await new Promise(resolve => s.listen(0, '127.0.0.1', resolve))
  try { await run(`http://127.0.0.1:${s.address().port}`) }
  finally { await new Promise(resolve => s.close(resolve)) }
}

test('input and URL validation, tracking removal and binary exclusions', () => {
  assert.deepEqual(validateSmartInput({ urls: ['https://example.com/?utm_source=x#fragment', 'https://example.com/'] }).urls, ['https://example.com/'])
  assert.equal(normalizeUrl('/story?b=2&a=1#foo', 'https://example.com'), 'https://example.com/story?a=1&b=2')
  for (const value of [undefined, '', 'javascript:alert(1)', 'https://user:password@example.com/', 'https://example.com/file.pdf']) assert.equal(normalizeUrl(value, 'https://example.com/'), null)
  for (const input of [null, [], {}, { urls: [] }, { urls: ['bad'] }, { urls: ['https://example.com'], maxDepth: -1 }, { urls: ['https://example.com'], maxRequests: 0 }]) assert.throws(() => validateSmartInput(input))
})

test('article extraction returns readable text and metadata without refetching', async () => {
  const result = await extractContent(article('<link rel="canonical" href="/canonical">'), 'https://example.com/story')
  assert.equal(result.method, 'article')
  assert.match(result.text, /practical content crawler/)
  assert.doesNotMatch(result.text, /Menu noise|<p>/)
  assert.equal(result.canonicalUrl, 'https://example.com/canonical')
  assert.equal(result.author, 'Test Author')
})

test('non-article fallback excludes navigation and hidden content', async () => {
  const result = await extractContent('<html><head><title>About</title></head><body><nav>Noise</nav><main><h1>About us</h1><p>A small useful page.</p><div hidden>Secret noise</div></main><script>alert(1)</script></body></html>', 'https://example.com/about')
  assert.equal(result.method, 'fallback')
  assert.match(result.text, /small useful page/)
  assert.doesNotMatch(result.text, /Noise|Secret|alert/)
  assert.equal(result.canonicalUrl, result.url)
})

test('empty JavaScript shells fail explicitly and foreign canonicals are ignored', async () => {
  await assert.rejects(extractContent('<html><body><script>app()</script></body></html>', 'https://example.com'), /No readable content/)
  const result = await extractContent(article('<link rel="canonical" href="https://other.test/story">'), 'https://example.com/story')
  assert.equal(result.canonicalUrl, 'https://example.com/story')
})

test('same-origin bounded crawl follows links, respects robots and canonical deduplication', async () => {
  const saved = [], paths = []
  await server((req, res) => {
    paths.push(req.url)
    if (req.url === '/robots.txt') return res.end('User-agent: *\nDisallow: /blocked')
    res.setHeader('Content-Type', 'text/html')
    if (req.url === '/') return res.end(article() + '<a href="/story?utm_source=x">Story</a><a href="/alias">Alias</a><a href="/blocked">Blocked</a><a href="https://other.test/">Foreign</a><a href="/file.pdf">Asset</a>')
    if (req.url === '/story' || req.url === '/alias') return res.end(article('<link rel="canonical" href="/story">') + '<a href="/too-deep">Deep</a>')
    res.statusCode = 404; res.end('Missing')
  }, async base => {
    const crawl = createSmartCrawler(validateSmartInput({ urls: [base], maxDepth: 1 }), { configuration: config(), pushData: item => saved.push(item) })
    const summary = await crawl.run()
    assert.equal(summary.pages, 2)
    assert.equal(summary.complete, false) // robots excluded a discovered URL
  })
  assert.ok(paths.includes('/robots.txt'))
  assert.ok(paths.includes('/story'))
  for (const skipped of ['/blocked', '/file.pdf', '/too-deep']) assert.ok(!paths.includes(skipped), skipped)
  assert.equal(new Set(saved.map(item => item.canonicalUrl)).size, 2)
})

test('depth zero fetches only seeds and request limits mark truncation', async () => {
  for (const options of [{ maxDepth: 0, maxRequests: 10 }, { maxDepth: 2, maxRequests: 1 }]) {
    let hits = 0
    await server((req, res) => { hits++; res.setHeader('Content-Type', 'text/html'); res.end(article() + '<a href="/next">Next</a>') }, async base => {
      const crawl = createSmartCrawler(validateSmartInput({ urls: [base], ...options }), { configuration: config(), pushData: async () => {}, respectRobotsTxtFile: false })
      assert.equal((await crawl.run()).complete, options.maxDepth === 0)
    })
    assert.equal(hits, 1)
  }
})

test('failed access propagates, with no fallback requests', async () => {
  let hits = 0
  await server((req, res) => { hits++; res.statusCode = 403; res.end('Forbidden') }, async base => {
    const crawl = createSmartCrawler(validateSmartInput({ urls: [base] }), { configuration: config(), pushData: async () => {}, respectRobotsTxtFile: false })
    await assert.rejects(crawl.run())
    assert.equal(crawl.summary.failedRequests, 1)
  })
  assert.equal(hits, 1)
})

test('distribution builds and includes the modern extractor version', async () => {
  const { mkdtempSync, realpathSync, mkdirSync, cpSync, symlinkSync, readFileSync, writeFileSync, readdirSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { resolve, join } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const { execFileSync, spawn } = await import('node:child_process')
  const root = fileURLToPath(new URL('../', import.meta.url))
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'smart-build-test-')))
  try {
    for (const folder of ['actors/_utils', 'packages/bundler/lib']) mkdirSync(join(dir, folder), { recursive: true })
    for (const file of ['actors/website-content-crawler-smart.ts', 'actors/_utils/smart-content.js', 'actors/package.json', 'packages/bundler/index.js', 'packages/bundler/lib/deps.js']) cpSync(resolve(root, file), join(dir, file))
    for (const folder of ['actors', 'packages/bundler']) symlinkSync(resolve(root, folder, 'node_modules'), join(dir, folder, 'node_modules'), 'dir')
    execFileSync(process.execPath, [join(dir, 'packages/bundler/index.js'), `--glob=${join(dir, 'actors/website-content-crawler-smart.ts')}`], { cwd: dir })
    const dist = join(dir, 'actors-dist/website-content-crawler-smart')
    const dependencies = JSON.parse(readFileSync(join(dist, 'package.json'))).dependencies
    assert.equal(dependencies['@extractus/article-extractor'], '^9.0.1')
    assert.equal(dependencies.apify, '^3.7.2')
    assert.equal(dependencies.crawlee, '^3.18.2')
    execFileSync(process.execPath, ['--check', join(dist, 'main.js')])
    symlinkSync(resolve(root, 'actors/node_modules'), join(dist, 'node_modules'), 'dir')
    await server((req, res) => {
      if (req.url === '/robots.txt') return res.end('User-agent: *\nAllow: /')
      res.setHeader('Content-Type', 'text/html'); res.end(article())
    }, async base => {
      const storage = join(dir, 'storage'), kv = join(storage, 'key_value_stores/default')
      mkdirSync(kv, { recursive: true })
      writeFileSync(join(kv, 'INPUT.json'), JSON.stringify({ urls: [base], maxDepth: 0 }))
      const child = spawn(process.execPath, [join(dist, 'main.js')], {
        cwd: dist,
        env: { PATH: process.env.PATH, HOME: process.env.HOME, CRAWLEE_STORAGE_DIR: storage, APIFY_LOCAL_STORAGE_DIR: storage },
      })
      let output = ''
      child.stdout.on('data', data => { output += data })
      child.stderr.on('data', data => { output += data })
      const timeout = setTimeout(() => child.kill('SIGKILL'), 20_000)
      try {
        const exit = await new Promise((resolve, reject) => { child.on('error', reject); child.on('close', resolve) })
        assert.equal(exit, 0, output)
      } finally { clearTimeout(timeout) }
      assert.equal(readdirSync(join(storage, 'datasets/default')).filter(file => /^\d+\.json$/.test(file)).length, 1)
      const summary = JSON.parse(readFileSync(join(kv, 'CRAWL_SUMMARY.json')))
      assert.deepEqual(summary, { pages: 1, articlePages: 1, fallbackPages: 0, failedRequests: 0, complete: true })
    })
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
