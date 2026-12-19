// Distributions copy local utilities verbatim, so compare bytes.
const fs = require(`node:fs`)
const path = require(`node:path`)
const { execFileSync } = require(`node:child_process`)
const root = path.resolve(__dirname, `..`)
const check = process.argv.includes(`--check`)
const files = execFileSync(`git`, [`ls-files`, `-z`, `actors-dist`], { cwd: root, encoding: `utf8` }).split(`\0`).filter(Boolean)
for (const file of files) {
  const match = file.match(/^actors-dist\/[^/]+\/(_utils\/.+)$/)
  if (!match) continue
  const source = path.join(root, `actors`, match[1])
  const target = path.join(root, file)
  if (!fs.existsSync(source)) {
    console.error(`Missing source for ${file}: ${path.relative(root, source)}`)
    process.exitCode = 1
  } else if (check) {
    if (!fs.existsSync(target) || !fs.readFileSync(source).equals(fs.readFileSync(target))) {
      console.error(`Out of sync: ${file}`)
      process.exitCode = 1
    }
  } else {
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(source, target)
    console.log(`Regenerated ${file}`)
  }
}
