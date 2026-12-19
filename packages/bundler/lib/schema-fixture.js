const fs = require(`node:fs`)
const path = require(`node:path`)
const os = require(`node:os`)
const { execFileSync } = require(`node:child_process`)

module.exports = function build (source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `output-schema-`))
  try {
    const entry = path.join(dir, `actors`, `example.ts`)
    fs.mkdirSync(path.dirname(entry))
    fs.writeFileSync(entry, source)
    execFileSync(process.execPath, [path.resolve(__dirname, `../index.js`), `--file=${entry}`], { stdio: `pipe` })
    const read = file => JSON.parse(fs.readFileSync(path.join(dir, `actors-dist/example`, file)))
    return { actor: read(`.actor/actor.json`), input: read(`INPUT_SCHEMA.json`) }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
