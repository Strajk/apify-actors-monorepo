const ID = `no-secrets`

const { RuleTester } = require(`eslint`)

const fn = require(`../rules/${ID}`)
const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 2015, sourceType: `script` },
})

// Build predictable test values rather than copying credential-shaped samples.
const legacyFixture = Array.from({ length: 25 }, (_, i) => String.fromCharCode(97 + i)).join(``)
const modernFixture = [`apify`, `api`, legacyFixture].join(`_`)

const err = { messageId: ID }

describe(ID, () => {
  ruleTester.run(ID, fn, {
    valid: [
      { code: `crawler.get('.CalendarDayWrapperstyled__DayContainer-sc-1edka4h-0 fgOhcM')` },
      { code: `const token = 'apify_api_YOUR_TOKEN'` },
    ],
    invalid: [
      { code: `const token='${legacyFixture}'`, errors: [err] },
      { code: `const token='${modernFixture}'`, errors: [err] },
      { code: `const token=\`${modernFixture}\``, errors: [err] },
    ],
  })
})
