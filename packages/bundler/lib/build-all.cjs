const { execFileSync, spawnSync } = require(`node:child_process`)
const path = require(`node:path`)

const sources = execFileSync(`git`, [`ls-files`, `-z`, `--deduplicate`, `--`, `:(top,glob)actors/*.ts`], { encoding: `utf8` })
  .split(`\0`).filter(Boolean)
if (!sources.length) throw new Error(`[Bundler] No actor sources matched the Git index`)

const bundler = path.resolve(__dirname, `../index.js`)
// Separate processes keep SWC source offsets independent for each actor.
for (const source of sources) {
  const result = spawnSync(process.execPath, [bundler, `--file=${source}`], { stdio: `inherit` })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
