const ID = `no-get-value-input`
const { RuleTester } = require(`eslint`)
const rule = require(`./no-get-value-input`)
const tester = new RuleTester({ languageOptions: { ecmaVersion: 2020, sourceType: `module` } })
const errors = [{ messageId: ID }]

tester.run(ID, rule, {
  valid: [
    `Actor.getValue('STATS')`,
    `foo.getValue('INPUT')`,
    `Actor.getValue()`,
    `Actor.getValue(key)`,
    `Actor.getValue(\`IN\${suffix}\`)`,
    `Actor.getValue('INPUT', options)`,
    `Actor.getInput()`,
  ],
  invalid: [
    { code: `Actor.getValue('INPUT')`, errors, output: `Actor.getInput()` },
    { code: `Actor.getValue(\`INPUT\`)`, errors, output: `Actor.getInput()` },
    { code: `Actor?.getValue(\`INPUT\`)`, errors, output: `Actor?.getInput()` },
    { code: `Apify.getValue('INPUT')`, errors, output: `Apify.getInput()` },
    { code: `Apify.getValue(\`INPUT\`)`, errors, output: `Apify.getInput()` },
  ],
})
