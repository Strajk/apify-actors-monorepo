const fs = require(`node:fs`)
const path = require(`node:path`)
const os = require(`node:os`)
const deps = require(`./deps`)
let dir
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), `actor-deps-`)) })
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))
const file = (name, source) => { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), source) }

test(`collects packages without resolving npm declarations or exports`, () => {
  file(`main.ts`, `import { extractFromHtml } from '@extractus/article-extractor'; import x from 'package/subpath'; import fs from 'node:fs'; import './helper.js';`)
  file(`helper.js`, `export { x } from '@scope/package/subpath'; require('path'); require('other/subpath');`)
  expect(deps(path.join(dir, `main.ts`), dir)).toEqual({ localDeps: [`helper.js`], npmDeps: [`@extractus/article-extractor`, `package`, `@scope/package`, `other`] })
})
test(`handles cycles, dynamic imports and type-only imports`, () => {
  file(`main.ts`, `import type { X } from 'types-only'; import { type Y } from 'also-types'; import './helper'; import('dynamic/subpath');`)
  file(`helper.js`, `import './main.ts';`)
  expect(deps(path.join(dir, `main.ts`), dir)).toEqual({ localDeps: [`helper.js`], npmDeps: [`dynamic`] })
})
test(`reports unresolved local dependencies`, () => {
  file(`main.ts`, `import './missing.js'`)
  expect(() => deps(path.join(dir, `main.ts`), dir)).toThrow(`Cannot resolve local import`)
})
