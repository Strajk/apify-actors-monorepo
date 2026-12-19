const ID = `prefer-apify-sdk-log`
const { RuleTester } = require(`eslint`)

const fn = require(`../rules/${ID}`)
const ruleTester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: `script` } })

const err = { messageId: ID }

describe(ID, () => {
  ruleTester.run(ID, fn, {
    valid: [
      { code: `Apify.utils.log('foo')` },
      { code: `log('foo')` },
    ],
    invalid: [
      {
        code: `console.log('foo')`,
        errors: [err],
      },
      {
        code: `console.dir(foo)`,
        errors: [err],
      },
    ],
  })
})
