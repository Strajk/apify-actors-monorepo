const assert = require(`node:assert/strict`)
const { execFileSync, spawnSync } = require(`node:child_process`)
const fs = require(`node:fs`)
const os = require(`node:os`)
const path = require(`node:path`)
const { test } = require(`node:test`)

test(`check mode detects drift without writing and sync restores tracked copies`, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `sync-dist-utils-`))
  const source = `actors/_utils/common.js`
  const target = `actors-dist/demo/_utils/common.js`
  const ignored = `actors-dist/demo/_utils/local.js`
  const script = `scripts/sync-dist-utils.cjs`
  const write = (file, contents) => {
    const fullPath = path.join(root, file)
    fs.mkdirSync(path.dirname(fullPath), { recursive: true })
    fs.writeFileSync(fullPath, contents)
  }
  const read = file => fs.readFileSync(path.join(root, file), `utf8`)
  const run = (...args) => {
    const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: `utf8`, timeout: 10_000 })
    if (result.error) throw result.error
    return result
  }

  try {
    write(script, fs.readFileSync(path.join(__dirname, `sync-dist-utils.cjs`)))
    write(source, `current`)
    write(target, `previous`)
    write(ignored, `untracked`)
    execFileSync(`git`, [`init`, `-q`], { cwd: root })
    execFileSync(`git`, [`add`, `--`, target], { cwd: root })

    const drift = run(`--check`)
    assert.equal(drift.status, 1)
    assert.ok(drift.stderr.includes(target))
    assert.equal(read(target), `previous`)
    fs.unlinkSync(path.join(root, target))
    assert.equal(run(`--check`).status, 1)
    assert.ok(!fs.existsSync(path.join(root, target)))

    const sync = run()
    assert.equal(sync.status, 0, sync.stderr)
    assert.equal(read(target), `current`)
    assert.equal(read(ignored), `untracked`)
    assert.equal(run(`--check`).status, 0)

    fs.unlinkSync(path.join(root, source))
    const missing = run(`--check`)
    assert.equal(missing.status, 1)
    assert.ok(missing.stderr.includes(source))
    assert.equal(read(target), `current`)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
