import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'
import actorPreset from '../packages/eslint-config-apify-actor/index.js'

const eslint = new ESLint()

for (const [filePath, code] of [
  [`actors/lint-smoke.ts`, `type Output = { value: string }; enum Mode { FULL }; const mode: Mode = Mode.FULL; void mode;`],
  [`packages/lint-smoke.cjs`, `const fs = require(\`node:fs\`); module.exports = fs;`],
  [`actors/lint-smoke.node-test.js`, `test(\`works\`, () => { expect(true).toBe(true) });`],
]) {
  test(`flat configuration supports ${filePath}`, async () => {
    const [result] = await eslint.lintText(code, { filePath })
    assert.equal(result.errorCount, 0, JSON.stringify(result.messages))
  })
}

test(`backtick policy uses the supported stylistic plugin`, async () => {
  const [result] = await eslint.lintText(`const value = "bad quotes"; console.log(value)`, { filePath: `actors/lint-smoke.ts` })
  assert.ok(result.messages.some(message => message.ruleId === `@stylistic/quotes`))
})

test(`generated files are ignored but tests and utilities are not`, async () => {
  assert.equal(await eslint.isPathIgnored(`actors/canyon-com.js`), true)
  assert.equal(await eslint.isPathIgnored(`actors-dist/canyon-com/main.js`), true)
  assert.equal(await eslint.isPathIgnored(`actors/canyon-com.node-test.js`), false)
  assert.equal(await eslint.isPathIgnored(`actors/_utils/canyon.js`), false)
})

test(`shareable actor preset loads and executes its local rule plugin`, async () => {
  const instance = new ESLint({ overrideConfigFile: true, overrideConfig: actorPreset })
  const [result] = await instance.lintText(`console.log(\`example\`)`, { filePath: `lint-smoke.js` })
  assert.ok(result.messages.some(message => message.ruleId === `@apify/apify-actor/prefer-apify-sdk-log`))
})

test(`shareable preset resolves the actor project for type-aware linting`, async () => {
  const instance = new ESLint({ overrideConfigFile: true, overrideConfig: actorPreset })
  const [result] = await instance.lintText(`Promise.resolve(42)`, { filePath: `actors/alza.ts` })
  assert.ok(result.messages.some(message => message.ruleId === `@typescript-eslint/no-floating-promises`), JSON.stringify(result.messages))
})

test(`repo lint skips untracked drafts, honors ignores and reads tracked working-tree edits`, t => {
  const cwd = mkdtempSync(join(tmpdir(), `lint-tracked-`))
  t.after(() => rmSync(cwd, { force: true, recursive: true }))
  const lint = fileURLToPath(new URL(`./lint-tracked.cjs`, import.meta.url))
  const write = (name, source) => writeFileSync(join(cwd, name), source)
  const check = () => spawnSync(process.execPath, [lint, `--max-warnings=0`], { cwd, encoding: `utf8` })

  execFileSync(`git`, [`init`, `--quiet`], { cwd })
  write(`eslint.config.mjs`, `export default [{ ignores: ['ignored.js'] }, { rules: { 'no-debugger': 'warn' } }]`)
  write(`tracked [source].js`, `console.log('before')`)
  write(`ignored.js`, `const = ;`)
  write(`scratch.js`, `const = ;`)
  write(`deleted.js`, `const = ;`)
  execFileSync(`git`, [`add`, `--force`, `--`, `eslint.config.mjs`, `tracked [source].js`, `ignored.js`, `deleted.js`], { cwd })
  rmSync(join(cwd, `deleted.js`))

  const clean = check()
  assert.equal(clean.status, 0, clean.stdout + clean.stderr)

  write(`tracked [source].js`, `debugger;`)
  const warning = check()
  assert.equal(warning.status, 1, warning.stdout + warning.stderr)
  assert.match(warning.stdout, /tracked \[source\]\.js/)
  assert.match(warning.stdout, /no-debugger/)
})
