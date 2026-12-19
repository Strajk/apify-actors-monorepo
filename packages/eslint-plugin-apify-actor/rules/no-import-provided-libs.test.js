const ID = `no-import-provided-libs`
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
      { code: `const _ = require('underscore')` },
    ],
    invalid: [
      {
        code: `const cheerio = require('cheerio')`,
        errors: [err],
      },
      {
        code: `import cheerio from 'cheerio'`,
        errors: [err],
      },
      {
        code: `import cheerio from 'puppeteer'`,
        errors: [err],
      },
      // TODO: Enable in the future
      // { code: "const import = import('cheerio')", errors: [ err ] },
    ],
  })
})
