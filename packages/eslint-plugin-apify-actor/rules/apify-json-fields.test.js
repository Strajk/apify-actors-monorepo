const ID = `apify-json-fields`
const { RuleTester } = require(`eslint`)
const { stripIndents } = require(`common-tags`)

const fn = require(`../rules/${ID}`)
const ruleTester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: `script` } })

const err = { messageId: ID }

describe.skip(ID, () => {
  ruleTester.run(ID, fn, {
    valid: [
      {
        filename: `apify.json`,
        code: stripIndents`
          {
              "name": "covid-az",
              "version": "0.0",
              "buildTag": "latest",
              "env": null,
              "template": "cheerio_crawler"
          }
        `,
      },
    ],
    invalid: [
      {
        filename: `apify.json`,
        code: stripIndents`
          {

          }
        `,
        errors: [err],
      },
    ],
  })
})
