const fs = require(`node:fs`)
const path = require(`node:path`)
const os = require(`node:os`)
const { execFileSync } = require(`node:child_process`)

// Exercise the real build so AST collection and schema generation stay compatible.
test.each([
  [`{ url: string }[]`, `requestListSources`, [{ url: `https://example.com` }]],
  [`[{ url: string }]`, `requestListSources`, [{ url: `https://example.com` }]],
  [`string[]`, `stringList`, undefined],
])(`generates the correct URL editor for %s`, (type, editor, prefill) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `actor-schema-`))
  try {
    const sourceDir = path.join(dir, `actors`)
    fs.mkdirSync(sourceDir)
    const entry = path.join(sourceDir, `example.ts`)
    fs.writeFileSync(entry, `/**
 * @title: Schema example
 * */
type Input = {
  urls: ${type}, // e.g. https://example.com
  settings: { enabled: boolean },
};
type Output = { title: string };
`)
    execFileSync(process.execPath, [path.resolve(__dirname, `../index.js`), `--glob=${entry}`], { stdio: `pipe` })
    const schema = JSON.parse(fs.readFileSync(path.join(dir, `actors-dist/example/INPUT_SCHEMA.json`)))
    expect(schema.properties.urls.editor).toBe(editor)
    expect(schema.properties.urls.prefill).toEqual(prefill)
    expect(schema.properties.settings).toMatchObject({ type: `object`, editor: `json` })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
