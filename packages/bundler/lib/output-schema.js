const { fieldDocs } = require(`./field-docs`)

// A dataset schema describes one JSON row. Apify validates writes against it,
// so a nullable field must accept null even when its key is required.
function collectOutput (aliases, bytes, formats) {
  if (!aliases.has(`Output`)) return

  function objectSchema (node, path, stack) {
    const properties = Object.create(null)
    const required = []
    const schema = { type: `object`, properties }
    for (const member of node.members) {
      if (member.type === `TsIndexSignature` && member.typeAnnotation?.typeAnnotation.kind === `unknown`) {
        schema.additionalProperties = true
        continue
      }
      if (member.type !== `TsPropertySignature` || member.computed || !member.typeAnnotation) {
        throw new Error(`[Bundler] Expected a typed property in ${path}`)
      }
      const key = member.key.value
      const type = member.typeAnnotation.typeAnnotation
      const { optional, ...field } = fieldSchema(type, `${path}.${key}`, stack)
      if (!member.optional && !optional) required.push(key)
      const { title, description, example, format } = fieldDocs(bytes, member.span, key)
      if (path === `Output` && format) formats[key] = format
      properties[key] = { title, ...field, description, example: typedExample(example, baseType(field)) }
    }
    if (required.length) schema.required = required
    return schema
  }

  function fieldSchema (node, path, stack) {
    if (node.type === `TsEnumDeclaration`) {
      const choices = stringChoices(node.members)
      if (choices) return { type: `string`, enum: choices }
    }
    if (node.type === `TsTypeLiteral`) return objectSchema(node, path, stack)
    if (node.type === `TsArrayType`) {
      const { optional, ...items } = fieldSchema(node.elemType, `${path}[]`, stack)
      // JSON.stringify turns undefined array elements into null.
      return { type: `array`, items: optional ? nullable(items) : items }
    }
    if (node.type === `TsParenthesizedType`) return fieldSchema(node.typeAnnotation, path, stack)
    if (node.type === `TsKeywordType` && [`string`, `boolean`, `number`, `object`, `null`].includes(node.kind)) return { type: node.kind }
    if (node.type === `TsTypeReference`) {
      const name = node.typeName.value
      if (stack.includes(name)) throw new Error(`[Bundler] Recursive type ${name} at ${path}`)
      if (aliases.has(name) && !node.typeParams) return fieldSchema(aliases.get(name), path, [...stack, name])
      const [key, value] = node.typeParams?.params ?? []
      if (name === `Record` && key?.kind === `string` && value) {
        const additionalProperties = value.kind === `unknown` ? true : fieldSchema(value, path, stack)
        if (additionalProperties.optional) delete additionalProperties.optional
        return { type: `object`, additionalProperties }
      }
    }
    const types = node.type === `TsUnionType` ? node.types : [node]
    const values = types.filter(t => t.kind !== `null` && t.kind !== `undefined`)
    const choices = stringChoices(values)
    let schema
    if (choices) schema = { type: `string`, enum: choices }
    else if (node.type === `TsUnionType` && values.length === 1) schema = fieldSchema(values[0], path, stack)
    else throw new Error(`[Bundler] Unsupported type at ${path}: ${bytes.toString(`utf8`, node.span.start - 1, node.span.end - 1)}`)
    if (types.some(t => t.kind === `undefined`)) schema.optional = true
    if (types.some(t => t.kind === `null`)) return nullable(schema)
    return schema
  }

  const fields = fieldSchema(aliases.get(`Output`), `Output`, [`Output`])
  if (!fields.properties || fields.type !== `object` || fields.optional) throw new Error(`[Bundler] Output must describe one dataset object`)
  return fields
}

function nullable (schema) {
  if (Array.isArray(schema.type) || schema.type === `null`) return schema
  schema.type = [schema.type, `null`]
  if (schema.enum) schema.enum.push(null)
  return schema
}

function stringChoices (types) {
  if (!types.length) return
  const values = types.map(member => {
    const literal = member.literal ?? member.init
    if (literal?.type === `StringLiteral`) return literal.value
    if (literal?.type === `TemplateLiteral` && literal.quasis.length === 1) return literal.quasis[0].cooked
  })
  if (values.every(value => typeof value === `string`)) return [...new Set(values)]
}

function typedExample (example, type) {
  if (example && type === `string`) return example
  if (example && type === `number` && Number.isFinite(Number(example))) return Number(example)
  if (type === `boolean` && [`true`, `false`].includes(example)) return example === `true`
}

function baseType ({ type }) {
  return Array.isArray(type) ? type[0] : type
}

function columnFormat (key, field) {
  const type = baseType(field)
  if (type !== `string` && type !== `null`) return type
  if (key === `img` || key === `image`) return `image`
  return key === `link` || /url/i.test(key) ? `link` : `text`
}

function datasetViews (fields, overview, options) {
  // Projecting an open record onto just its known keys would hide upstream data.
  if (fields.additionalProperties && !overview) return {}
  const keys = overview ? overview.split(/\s*,\s*/) : Object.keys(fields.properties)
  if (new Set(keys).size !== keys.length) throw new Error(`[Bundler] Duplicate overview fields: ${overview}`)
  const properties = Object.fromEntries(keys.map(key => {
    const field = fields.properties[key]
    if (!field) throw new Error(`[Bundler] Unknown overview field: ${key}`)
    const format = options[key] ?? columnFormat(key, field)
    if (![`text`, `number`, `boolean`, `date`, `link`, `image`, `array`, `object`].includes(format)) {
      throw new Error(`[Bundler] Unsupported display format for ${key}: ${format}`)
    }
    return [key, { label: field.title, format }]
  }))
  return {
    overview: {
      title: `Overview`,
      description: `Overview of the most important fields`,
      transformation: { fields: keys },
      display: { component: `table`, properties },
    },
  }
}

function outputManifest ({ Output: fields, title, description, overview, formats, ...metadata }) {
  const output = { actorOutputSchemaVersion: 1, title, properties: {} }
  if (fields) output.properties.results = { type: `string`, title: `Results`, template: `{{links.apiDefaultDatasetUrl}}/items` }
  for (const [key, value] of Object.entries(metadata)) {
    if (!key.startsWith(`outputFile.`)) continue
    const name = key.slice(`outputFile.`.length)
    const match = /^([\w-]+(?:\.[\w-]+)*)\s+(\S.*)$/.exec(value)
    if (!/^\w+$/.test(name) || name in output.properties || !match) {
      throw new Error(`[Bundler] Invalid @${key}. Expected a unique output name, filename and title`)
    }
    const [, file, label] = match
    output.properties[name] = { type: `string`, title: label, template: `{{links.apiDefaultKeyValueStoreUrl}}/records/${file}` }
  }
  if (!fields) return { output }
  const dataset = { actorSpecification: 1, title, description, fields, views: datasetViews(fields, overview, formats) }
  return { output, storages: { dataset } }
}

module.exports = { collectOutput, outputManifest, stringChoices }
