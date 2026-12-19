/* eslint-disable no-restricted-syntax */
const fs = require(`fs`)
const path = require(`path`)

const parentFile = module.parent && module.parent.filename
const parentDirectory = path.dirname(parentFile || `.`)

// Simplified version of https://github.com/sindresorhus/import-modules
// modified to ignore *.test.js
function importModules (directory) {
  // eslint-disable-next-line no-param-reassign
  directory = path.resolve(parentDirectory, directory || ``)
  const files = fs.readdirSync(directory)
  const done = new Set()
  const returnValue = {}
  for (const file of files) {
    const filenameStem = path.basename(file)
      .replace(/\.\w+$/, ``)
    const fullPath = path.join(directory, file)

    if (
      done.has(filenameStem) ||
            fullPath === parentFile ||
            path.extname(file) !== `.js` ||
            file.endsWith(`.test.js`) ||
            filenameStem[0] === `_` ||
            filenameStem[0] === `.`
    ) {
      continue // eslint-disable-line no-continue
    }

    // eslint-disable-next-line global-require
    returnValue[filenameStem] = require(fullPath)
    done.add(filenameStem)
  }

  return returnValue
}

module.exports = {
  importModules,
}
