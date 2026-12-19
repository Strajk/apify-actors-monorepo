import assert from 'node:assert/strict'
import { test } from 'node:test'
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
