const removeAccents = require(`remove-accents`)

function toSafeName (name) {
  if (!name) return ``
  // Double check that it is safe for both apify and npm
  let transformed = name
    .replace(/\s/g, `-`)
    .replace(/[()]/g, ``) // there is already space before and after ()
    .replace(/\./g, `-`) // no dots
    .replace(/\//g, `-`) // no slashes
    .replace(/[><]/g, `-`) // no slashes
    .replace(/:/g, `-`) // no colons
    .toLowerCase()

  // replace multiple dashes with one
  transformed = transformed.replace(/-+/g, `-`)

  // remove-accents 0.5 keeps ß because it is not an accented letter, but names must stay ASCII.
  return removeAccents(transformed).replace(/ß/g, `ss`)
}

module.exports = {
  removeAccents,
  toSafeName,
}
