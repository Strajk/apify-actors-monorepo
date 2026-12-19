const { execFileSync, spawnSync } = require(`node:child_process`)
const { existsSync, readFileSync } = require(`node:fs`)
const path = require(`node:path`)

const sources = execFileSync(`git`, [`ls-files`, `-z`, `--deduplicate`, `--`, `:(top,glob)actors/*.ts`], { encoding: `utf8` })
  .split(`\0`).filter(Boolean)
if (!sources.length) throw new Error(`[Bundler] No actor sources matched the Git index`)

for (const source of sources) {
  const dir = path.join(`actors-dist`, path.basename(source, `.ts`))
  const missing = [`.actor/actor.json`, `INPUT_SCHEMA.json`].find(file => !existsSync(path.join(dir, file)))
  if (missing) {
    console.error(`[Bundler] Missing ${dir}/${missing}; rebuild the actor first`)
    process.exitCode = 1
    continue
  }
  // The CLI silently skips absent schemas, including stale pre-output builds.
  const { output, storages } = JSON.parse(readFileSync(path.join(dir, `.actor/actor.json`)))
  const dataset = storages?.dataset
  if (!output || (dataset && (!dataset.fields || !output.properties?.results))) {
    console.error(`[Bundler] Missing output link or dataset schema in ${dir}; rebuild the actor first`)
    process.exitCode = 1
    continue
  }
  console.log(`[Bundler] Validating ${dir}`)
  const result = spawnSync(`apify`, [`validate-schema`], { cwd: dir, stdio: `inherit` })
  if (result.error?.code === `ENOENT`) throw new Error(`Install the Apify CLI and make sure apify is on PATH`)
  if (result.error) throw result.error
  if (result.status !== 0) process.exitCode = 1
}
