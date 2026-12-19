const assert = require(`node:assert/strict`)
const Ajv = require(`ajv`)

// Apify validates serialized rows on write. "example" is its field annotation.
const ajv = new Ajv({ keywords: [`example`] })
module.exports = function assertDataset (actor, rows) {
  const { output, storages } = require(`../../actors-dist/${actor}/.actor/actor.json`)
  assert.equal(output.properties.results.template, `{{links.apiDefaultDatasetUrl}}/items`)
  const validate = ajv.compile(storages.dataset.fields)
  assert.ok(rows.length, `Expected at least one ${actor} row`)
  for (const row of rows) {
    if (!validate(JSON.parse(JSON.stringify(row)))) assert.fail(`${actor}: ${ajv.errorsText(validate.errors)}`)
  }
}
