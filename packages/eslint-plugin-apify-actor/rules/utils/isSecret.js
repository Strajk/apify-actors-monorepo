const knownWords = /between|check|click|element|error|notify|random|request|selector|success|validation|wait/i

// A heuristic for Apify credentials, not a general-purpose secret scanner.
module.exports = function isSecret (value) {
  if (typeof value !== `string`) return false
  // The explicit modern prefix is stronger evidence than legacy entropy checks.
  if (/^apify_api_[a-z0-9]{20,80}$/i.test(value)) return true
  // Legacy generated tokens can contain only letters; digits are not required.
  if (!/^[a-z0-9]{25}$/i.test(value) || knownWords.test(value)) return false
  const counts = new Map()
  for (const char of value) counts.set(char, (counts.get(char) ?? 0) + 1)
  let entropy = 0
  for (const count of counts.values()) {
    const probability = count / value.length
    entropy -= probability * Math.log2(probability)
  }
  return entropy > 3.5
}
