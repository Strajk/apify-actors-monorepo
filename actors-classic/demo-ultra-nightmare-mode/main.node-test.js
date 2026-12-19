import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const main = fileURLToPath(new URL(`./main.js`, import.meta.url))

test(`a failed product request is saved without stopping the queue`, () => {
  const root = mkdtempSync(join(tmpdir(), `request-failure-demo-`))
  const storage = join(root, `storage`)
  try {
    const result = spawnSync(process.execPath, [main], {
      cwd: root,
      env: { PATH: process.env.PATH, HOME: root, CRAWLEE_STORAGE_DIR: storage },
      encoding: `utf8`,
      timeout: 15_000,
    })
    if (result.error) throw result.error
    assert.equal(result.status, 0, result.stdout + result.stderr)

    const dataset = join(storage, `datasets/default`)
    const records = readdirSync(dataset).filter(file => /^\d+\.json$/.test(file)).sort()
      .map(file => JSON.parse(readFileSync(join(dataset, file), `utf8`)))
    assert.deepEqual(records, [
      { id: `1`, status: `SUCCEEDED` },
      { id: `fail`, status: `FAILED`, error: `Simulated product failure` },
      { id: `2`, status: `SUCCEEDED` },
    ])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
