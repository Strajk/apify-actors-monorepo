import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
const html = title => `<div class="hero"><a href="/sale"><img src="/banner.jpg" alt="Sale">${title}</a></div>`
async function server (handler, run) {
  const s = createServer(handler); await new Promise(resolve => s.listen(0, `127.0.0.1`, resolve))
  try { await run(`http://127.0.0.1:${s.address().port}/`) }
  finally { await new Promise(resolve => s.close(resolve)) }
}

test(`generated actor persists snapshots across three separate runs`, async () => {
  const { mkdtempSync, realpathSync, mkdirSync, cpSync, symlinkSync, writeFileSync, readFileSync, readdirSync, rmSync } = await import(`node:fs`)
  const { tmpdir } = await import(`node:os`)
  const { resolve, join } = await import(`node:path`)
  const { fileURLToPath } = await import(`node:url`)
  const { execFileSync, spawn } = await import(`node:child_process`)
  const root = fileURLToPath(new URL(`../`, import.meta.url))
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deals-build-test-`)))
  try {
    for (const folder of [`actors`, `packages/bundler/lib`]) mkdirSync(join(dir, folder), { recursive: true })
    for (const file of [`actors/bike-deals-monitor.ts`, `actors/package.json`, `packages/bundler/index.js`, `packages/bundler/lib/deps.js`]) cpSync(resolve(root, file), join(dir, file))
    for (const folder of [`actors`, `packages/bundler`]) symlinkSync(resolve(root, folder, `node_modules`), join(dir, folder, `node_modules`), `dir`)
    execFileSync(process.execPath, [join(dir, `packages/bundler/index.js`), `--glob=${join(dir, `actors/bike-deals-monitor.ts`)}`], { cwd: dir })
    const dist = join(dir, `actors-dist/bike-deals-monitor`)
    const pkg = JSON.parse(readFileSync(join(dist, `package.json`)))
    assert.equal(pkg.dependencies.apify, `^3.7.2`); assert.equal(pkg.dependencies.crawlee, `^3.18.2`)
    assert.equal(JSON.parse(readFileSync(join(dist, `INPUT_SCHEMA.json`))).properties.targets.editor, `json`)
    assert.match(readFileSync(join(dist, `Dockerfile`), `utf8`), /FROM apify\/actor-node:24/)
    symlinkSync(resolve(root, `actors/node_modules`), join(dist, `node_modules`), `dir`)
    let title = `Sale`
    await server((req, res) => { res.setHeader(`Content-Type`, `text/html`); res.end(html(title)) }, async url => {
      const storage = join(dir, `storage`), kv = join(storage, `key_value_stores/default`)
      for (const expected of [`BASELINE`, `UNCHANGED`, `CHANGED`]) {
        if (expected === `CHANGED`) title = `New offer`
        mkdirSync(kv, { recursive: true })
        writeFileSync(join(kv, `INPUT.json`), JSON.stringify({ targets: { fixture: { url, selector: `.hero` } }, stateStoreName: `fixture-monitor` }))
        const child = spawn(process.execPath, [join(dist, `main.js`)], { cwd: dist, env: { PATH: process.env.PATH, HOME: process.env.HOME, CRAWLEE_STORAGE_DIR: storage, APIFY_LOCAL_STORAGE_DIR: storage } })
        let output = ``; child.stdout.on(`data`, data => { output += data }); child.stderr.on(`data`, data => { output += data })
        const timer = setTimeout(() => child.kill(`SIGKILL`), 20_000)
        try {
          const code = await new Promise((resolve, reject) => { child.on(`error`, reject); child.on(`close`, resolve) })
          assert.equal(code, 0, output)
        } finally { clearTimeout(timer) }
        const dataset = join(storage, `datasets/default`)
        const records = readdirSync(dataset).filter(file => /^\d+\.json$/.test(file)).map(file => JSON.parse(readFileSync(join(dataset, file))))
        assert.equal(records.length, 1)
        assert.equal(records[0].status, expected)
      }
    })
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
