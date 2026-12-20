const { execFileSync, spawnSync } = require(`node:child_process`)
const { existsSync } = require(`node:fs`)
const path = require(`node:path`)

// The index still lists files deleted or moved before staging.
const files = execFileSync(`git`, [`ls-files`, `-z`, `--deduplicate`], { encoding: `utf8` })
  .split(`\0`).filter(file => file && existsSync(file))
const eslint = path.join(path.dirname(require.resolve(`eslint/package.json`)), `bin/eslint.js`)
const result = spawnSync(process.execPath, [
  eslint, `--no-warn-ignored`, `--pass-on-no-patterns`, ...process.argv.slice(2), `--`, ...files,
], { stdio: `inherit` })
if (result.error) throw result.error
process.exitCode = result.status ?? 1
