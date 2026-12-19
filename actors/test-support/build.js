import { execFileSync } from 'node:child_process'
import { cpSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL(`../../`, import.meta.url))

// Copy the complete bundler library so new schema helpers work in isolated builds.
export function buildFixture (dir, actor, helpers = []) {
  const files = [
    `actors/${actor}.ts`, ...helpers.map(file => `actors/_utils/${file}`),
    `actors/package.json`, `packages/bundler/index.js`, `packages/bundler/lib`, `tsconfig.json`,
  ]
  for (const file of files) cpSync(join(root, file), join(dir, file), { recursive: true })
  for (const folder of [`actors`, `packages/bundler`]) {
    symlinkSync(join(root, folder, `node_modules`), join(dir, folder, `node_modules`), `dir`)
  }
  execFileSync(process.execPath, [`packages/bundler/index.js`, `--file=actors/${actor}.ts`], { cwd: dir })
  const dist = join(dir, `actors-dist`, actor)
  symlinkSync(join(root, `actors/node_modules`), join(dist, `node_modules`), `dir`)
  return dist
}
