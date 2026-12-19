import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const main = fileURLToPath(new URL(`./main.js`, import.meta.url))
for (const mode of [`PERSISTENT`, `MEMORY`]) {
  test(`${mode} queue deduplicates within a run and has the expected lifetime`, () => {
    const root = mkdtempSync(join(tmpdir(), `request-queue-demo-`))
    const storage = join(root, `storage`)
    const kv = join(storage, `key_value_stores/default`)
    try {
      mkdirSync(kv, { recursive: true })
      const run = () => {
        writeFileSync(join(kv, `INPUT.json`), JSON.stringify({ mode }))
        const result = spawnSync(process.execPath, [main], {
          cwd: root,
          env: { PATH: process.env.PATH, HOME: root, CRAWLEE_STORAGE_DIR: storage },
          encoding: `utf8`,
          timeout: 15_000,
        })
        if (result.error) throw result.error
        assert.equal(result.status, 0, result.stdout + result.stderr)
        return JSON.parse(readFileSync(join(kv, `QUEUE_RESULT.json`), `utf8`))
      }

      assert.deepEqual(run(), { mode, firstAlreadyPresent: false, secondAlreadyPresent: true })
      assert.deepEqual(run(), { mode, firstAlreadyPresent: mode === `PERSISTENT`, secondAlreadyPresent: true })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
}
