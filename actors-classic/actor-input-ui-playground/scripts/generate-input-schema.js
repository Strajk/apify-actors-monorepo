const fs = require(`fs`)
const res = {}

// 🤠🤠🤠
// This script uses mutating tmp var using un-pure _ function,
// it's little bit un-orthodox, but it gets the job done and is very concise
let tmp
const _ = input => Object.assign({}, tmp, input) // Ugly, but allows very short calls

// Enum
// ---
tmp = { type: `string`, editor: `select` }
const _enum = [`one`, `two`, `three`] // enum is reserved word
res.enumBasic = _({ enum: _enum })
res.enumDefault = _({ enum: _enum, default: `three` })
res.enumPrefill = _({ enum: _enum, prefill: `three` })
res.enumExample = _({ enum: _enum, example: `three` })
res.enumNullable = _({ enum: _enum, nullable: true })
res.enumNullableNot = _({ enum: _enum, nullable: false })
res.enumTitles = _({ enum: _enum, enumTitles: [`One`, `Two`, `Three`] })
// res.sectionCaption = x({enum: _enum, sectionCaption: "Test sectionCaption"})
// res.sectionDescription = x({enum: _enum, sectionDescription: "Test sectionDescription"})
// res.sectionCaptionAndDescription = x({enum: _enum, sectionCaption: "Test sectionCaption", sectionDescription: "Test sectionCaption sectionDescription"})

// String
// ---
tmp = { type: `string`, editor: `textfield` }
res.stringBasic = _({})
res.stringDefault = _({ default: `default value` })
res.stringPrefill = _({ prefill: `prefill value` })
res.stringExample = _({ example: `example value` })
res.stringMin = _({ minLength: 3 })
res.stringMax = _({ maxLength: 8 })
res.stringMinMax = _({ minLength: 3, maxLength: 8 })
res.stringEditorJavascript = _({ editor: `javascript` })
res.stringEditorPython = _({ editor: `python` })
res.stringEditorTextarea = _({ editor: `textarea` })

// Array
// ---
tmp = { type: `array` }
// Array: stringList
tmp.editor = `stringList`
res.arrayStringListBasic = _({})
res.arrayStringListNullable = _({ nullable: true })
res.arrayStringListDefault = _({ default: [`default`] })
res.arrayStringListPrefill = _({ prefill: [`prefill`] })
res.arrayStringListExample = _({ example: [`example`] })
res.arrayStringListMinMax = _({ minItems: 3, maxItems: 5 })
res.arrayStringListUnique = _({ uniqueItems: true })
const pattern = `/^a.*z$/`
res.arrayStringListPatternKey = _({ patternKey: pattern })
res.arrayStringListPatternValue = _({ patternValue: pattern })
res.arrayStringListPatternKeyValue = _({ patternKey: pattern, patternValue: pattern })
// Array: json
tmp.editor = `json`
res.arrayJsonBasic = _({})
// Array: requestListSources
tmp.editor = `requestListSources`
res.arrayRequestListSourcesListBasic = _({})
// Array: pseudoUrls
tmp.editor = `pseudoUrls`
res.arrayPseudoUrlsBasic = _({})
// Array: keyValue
tmp.editor = `keyValue`
res.arrayKeyValueBasic = _({})
res.arrayKeyValuePlacehoder = _({ placeholderKey: `some key`, placeholderValue: `some value` })
res.arrayKeyValuePatternKey = _({ patternKey: pattern })
res.arrayKeyValuePatternValue = _({ patternValue: pattern })
res.arrayKeyValuePatternKeyValue = _({ patternKey: pattern, patternValue: pattern })

// Object
// ---
tmp = { type: `object` }
// Object: json
tmp.editor = `json`
res.objectJsonBasic = _({})
res.objectJsonPatternKey = _({ patternKey: pattern })
res.objectJsonPatternValue = _({ patternValue: pattern })
res.objectJsonPatternKeyValue = _({ patternKey: pattern, patternValue: pattern })
res.objectJsonMinMax = _({ minProperties: 2, maxProperties: 5 })
// Object: proxy
tmp.editor = `proxy`
res.objectProxyBasic = _({})

// Integer
// ---
tmp = { type: `integer` }
res.integerBasic = _({})
res.integerDefault = _({ default: 7 })
res.integerPrefill = _({ prefill: 7 })
res.integerExample = _({ example: 7 })
res.integerMin = _({ minimum: 3 })
res.integerMax = _({ maximum: 10 })
res.integerMinMax = _({ minimum: 3, maximum: 10 })
res.integerUnit = _({ unit: `KB` })

// Boolean
// ---
tmp = { type: `boolean` }
res.booleanBasic = _({})
res.booleanDefault = _({ default: true })
res.booleanExample = _({ example: true }) // ?
res.booleanGroup = _({ groupCaption: `test group caption` }) // ?

// Any
// ---
// TODO

// Generate
// ===
for (const [key, value] of Object.entries(res)) {
  res[key] = { // Re-assign for nicer order
    title: key,
    description: key,
    ...value,
  }
}

fs.writeFileSync(`./INPUT_SCHEMA.json`, JSON.stringify({
  title: `Inspector input`,
  type: `object`,
  schemaVersion: 1,
  properties: res,
}, null, 2))
