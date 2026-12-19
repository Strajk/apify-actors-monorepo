const ID = `prefer-apify-sdk-sleep`
const { RuleTester } = require(`eslint`)

const fn = require(`../rules/${ID}`)
const ruleTester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: `script` } })

// eslint-disable-next-line no-unused-vars
const err = { messageId: ID }

describe(ID, () => {
  ruleTester.run(ID, fn, {
    valid: [
      { code: `Apify.utils.sleep(1500);` },
    ],
    invalid: [
      // TODO
      // { code: "new Promise(resolve => setTimeout(resolve, ms));", errors: [ err ] },
    ],
  })
})
