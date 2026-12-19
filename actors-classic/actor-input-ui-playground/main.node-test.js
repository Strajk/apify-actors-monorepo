const assert = require(`node:assert/strict`)
const { spawnSync } = require(`node:child_process`)
const fs = require(`node:fs`)
const { tmpdir } = require(`node:os`)
const path = require(`node:path`)
const { test } = require(`node:test`)

function inTempDir (run) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), `input-playground-`))
  try { run(dir) } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

function runNode (file, cwd, storageDir) {
  const result = spawnSync(process.execPath, [path.join(__dirname, file)], {
    cwd,
    env: { PATH: process.env.PATH, HOME: cwd, CRAWLEE_STORAGE_DIR: storageDir },
    encoding: `utf8`,
    timeout: 15_000,
  })
  if (result.error) throw result.error
  assert.equal(result.status, 0, result.stdout + result.stderr)
  return result.stdout
}

test(`the generator reproduces the checked-in input schema`, () => inTempDir(dir => {
  runNode(`scripts/generate-input-schema.js`, dir, path.join(dir, `storage`))
  assert.deepEqual(
    fs.readFileSync(path.join(dir, `INPUT_SCHEMA.json`)),
    fs.readFileSync(path.join(__dirname, `INPUT_SCHEMA.json`)),
  )
}))

test(`the playground reads and prints local sample input`, () => inTempDir(dir => {
  const storageDir = path.join(dir, `storage`)
  const kv = path.join(storageDir, `key_value_stores/default`)
  fs.mkdirSync(kv, { recursive: true })
  fs.writeFileSync(path.join(kv, `INPUT.json`), JSON.stringify({ text: `fixture-value`, flag: true }))
  const output = runNode(`main.js`, dir, storageDir)
  assert.match(output, /text:\s*['"]fixture-value['"]/)
  assert.match(output, /flag:\s*true/)
}))
