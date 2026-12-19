const { upperFirst } = require(`lodash`)

function label (key) {
  const words = key.replaceAll(`_`, ` `).replace(/([a-z0-9])([A-Z])/g, `$1 $2`).toLowerCase()
  const abbreviations = { id: `ID`, ids: `IDs`, url: `URL`, urls: `URLs`, img: `image`, pid: `product ID`, guid: `GUID` }
  return upperFirst(words.replace(/\b(ids?|urls?|img|pid|guid)\b/g, word => abbreviations[word]))
}

// SWC spans are one-based UTF-8 byte offsets, including after non-ASCII text.
function fieldDocs (bytes, { start, end }, key) {
  const before = bytes.toString(`utf8`, 0, start - 1).trimEnd()
  const comment = before.endsWith(`*/`) ? before.slice(before.lastIndexOf(`/*`)) : ``
  const docs = comment.startsWith(`/**`) ? comment.slice(3, -2).replace(/^\s*\* ?/gm, ``).trim() : ``
  const description = docs.split(/(?:^|\s)@(?:label|format)\s/)[0].trim()
  const labelOverride = docs.match(/(?:^|\s)@label\s+([^@\n]+)/)?.[1].trim()
  const format = docs.match(/(?:^|\s)@format\s+(\S+)/)?.[1]
  const example = bytes.toString(`utf8`, end - 1).match(/^[ \t]*\/\/ e\.g\. (.+)/)?.[1].trim()
  return { title: labelOverride || label(key), description: description || undefined, example, format }
}

module.exports = { fieldDocs }
