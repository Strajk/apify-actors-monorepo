const ID = `no-forbidden-node-internals`
const { RuleTester } = require(`eslint`)

const fn = require(`../rules/${ID}`)
const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 6, // for `const`
    sourceType: `module`, // for `import`
  },
})

const err = { messageId: ID }

describe(ID, () => {
  ruleTester.run(ID, fn, {
    valid: [
      { code: `const _ = require('lodash')` },
    ],
    invalid: [
      {
        code: `const child_process = require('child_process')`,
        errors: [err],
      },
      {
        code: `const exec = require('child_process').exec`,
        errors: [err],
      },
      {
        code: `import fs from 'fs'`,
        errors: [err],
      },
      {
        code: `import { readFile } from 'fs'`,
        errors: [err],
      },
    ],
  })
})
