const ID = `no-unsafe-eval`
const { RuleTester } = require(`eslint`)

const fn = require(`../rules/${ID}`)
const ruleTester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: `script` } })

const err = { messageId: ID }

describe(ID, () => {
  ruleTester.run(ID, fn, {
    valid: [
      { code: `var safeEval = require('safe-eval'); safeEval(input)` },
    ],
    invalid: [
      {
        code: `eval(input)`,
        errors: [err],
      },
    ],
  })
})
