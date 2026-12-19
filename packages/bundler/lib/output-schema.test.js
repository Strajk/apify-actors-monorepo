const build = require(`./schema-fixture`)

test(`derives output links, dataset fields and the overview from one Output declaration`, () => {
  const { actor } = build(`
/**
 * @title: Ceník 🚲
 * */
type Output = {
  /** Code printed on the frame. */
  id: string, // e.g. 001
  price: number | null, // e.g. 19.95
  used?: boolean, // e.g. false
  state: 'NEW' | \`USED\` | null,
  parts: Part[] | undefined,
}
type Part = { name: string, details?: { tags: string[] } }
`)
  expect(actor.output).toMatchObject({
    actorOutputSchemaVersion: 1,
    properties: { results: { type: `string`, template: `{{links.apiDefaultDatasetUrl}}/items` } },
  })
  const { fields, views } = actor.storages.dataset
  expect(fields.required).toEqual([`id`, `price`, `state`])
  expect(fields.properties).toMatchObject({
    id: { type: `string`, description: `Code printed on the frame.`, example: `001` },
    price: { type: [`number`, `null`], example: 19.95 },
    used: { type: `boolean`, example: false },
    state: { type: [`string`, `null`], enum: [`NEW`, `USED`, null] },
    parts: { type: `array`, items: {
      type: `object`, required: [`name`],
      properties: { details: { properties: { tags: { type: `array`, items: { type: `string` } } } } },
    } },
  })
  expect(views.overview.transformation.fields).toEqual(Object.keys(fields.properties))
  expect(Object.values(views.overview.display.properties).map(c => c.format)).toEqual([`text`, `number`, `boolean`, `text`, `array`])
})

test(`keeps unmodeled upstream fields visible for pass-through records`, () => {
  const { fields, views } = build(`type Output = { id: string, [key: string]: unknown }`).actor.storages.dataset
  expect(fields).toMatchObject({ required: [`id`], additionalProperties: true })
  expect(views).toEqual({})
})

test(`resolves nullable aliases without leaking undefined into JSON Schema`, () => {
  const { fields } = build(`
type Output = { state: State | null, tags: Tag[], notes: Record<string, Tag>, tag: Tag | null }
enum State { NEW = 'new', USED = 'used' }
type Tag = string | null | undefined
`).actor.storages.dataset
  expect(fields.required).toEqual([`state`, `tags`, `notes`])
  expect(fields.properties.state.enum).toEqual([`new`, `used`, null])
  expect(fields.properties.tags.items).toEqual({ type: [`string`, `null`] })
  expect(fields.properties.notes.additionalProperties).toEqual({ type: [`string`, `null`] })
  expect(fields.properties.tag).toEqual({ title: `Tag`, type: [`string`, `null`] })
})

test.each([`Missing`, `Output`])(`reports unsupported or recursive types at the field that uses %s`, ref => {
  expect(() => build(`type Output = { data: ${ref} }`)).toThrow(/Output\.data/)
})

test(`overview settings never remove fields from the record schema`, () => {
  const { fields, views } = build(`/**
 * @overview: name, createdAt, url
 * */
type Output = {
  /** Product name. */
  name: string,
  url: string,
  /** When the offer appeared. @label Published @format date */
  createdAt: string,
  productId: string,
}`).actor.storages.dataset
  expect(fields.properties.productId.title).toBe(`Product ID`)
  expect(fields.properties.name).toEqual({ type: `string`, title: `Name`, description: `Product name.` })
  expect(views.overview.transformation.fields).toEqual([`name`, `createdAt`, `url`])
  expect(views.overview.display.properties).toEqual({
    name: { label: `Name`, format: `text` },
    createdAt: { label: `Published`, format: `date` },
    url: { label: `URL`, format: `link` },
  })
})

test(`exposes named records alongside the dataset without allowing path or name collisions`, () => {
  const withFile = annotation => build(`/**\n * @outputFile.${annotation}\n * */\ntype Output = { name: string }`)
  const { actor: { output } } = withFile(`feed: feed.xml RSS feed`)
  expect(Object.keys(output.properties)).toEqual([`results`, `feed`])
  expect(output.properties.feed).toEqual({
    type: `string`, title: `RSS feed`, template: `{{links.apiDefaultKeyValueStoreUrl}}/records/feed.xml`,
  })
  expect(() => withFile(`results: page.html Report`)).toThrow(/Invalid @outputFile/)
  expect(() => withFile(`feed: ../other/file Feed`)).toThrow(/Invalid @outputFile/)
})

test(`rejects unknown columns and formats`, () => {
  expect(() => build(`/**\n * @overview: typo\n * */\ntype Output = { name: string }`)).toThrow(/Unknown overview field: typo/)
  expect(() => build(`type Output = { /** Product. @format missing */ name: string }`)).toThrow(/Unsupported display format for name: missing/)
})
