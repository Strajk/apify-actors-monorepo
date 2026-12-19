const fs = require(`node:fs`)
const path = require(`node:path`)
const os = require(`node:os`)
const { execFileSync } = require(`node:child_process`)

// Exercise the real build so AST collection and schema generation stay compatible.
test.each([
  [`{ url: string }[]`, `requestListSources`, [{ url: `https://example.com` }]],
  [`[{ url: string }]`, `requestListSources`, [{ url: `https://example.com` }]],
  [`string[]`, `stringList`, undefined],
  [`{ url: string }[] | null`, `requestListSources`, [{ url: `https://example.com` }]],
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
  filters?: Record<string, string> | undefined,
};
type Output = { title: string, tags: string[] | null };
`)
    execFileSync(process.execPath, [path.resolve(__dirname, `../index.js`), `--glob=${entry}`], { stdio: `pipe` })
    const schema = JSON.parse(fs.readFileSync(path.join(dir, `actors-dist/example/INPUT_SCHEMA.json`)))
    expect(schema.properties.urls.editor).toBe(editor)
    expect(schema.properties.urls.prefill).toEqual(prefill)
    expect(schema.properties.settings).toMatchObject({ type: `object`, editor: `json` })
    expect(schema.properties.filters).toMatchObject({ type: `object`, editor: `json` })
    const actor = JSON.parse(fs.readFileSync(path.join(dir, `actors-dist/example/.actor/actor.json`)))
    expect(actor.storages.dataset.views.overview.display.columns).toContainEqual(
      expect.objectContaining({ field: `tags`, format: `array` }),
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test(`generates secret string editors without changing which inputs are required`, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `actor-schema-`))
  try {
    const entry = path.join(dir, `actors`, `secrets.ts`)
    fs.mkdirSync(path.dirname(entry))
    fs.writeFileSync(entry, `
type SecretString = string;
type Input = { token: SecretString, alternateToken?: SecretString, label: string };
`)
    execFileSync(process.execPath, [path.resolve(__dirname, `../index.js`), `--file=${entry}`], { stdio: `pipe` })
    const schema = JSON.parse(fs.readFileSync(path.join(dir, `actors-dist/secrets/INPUT_SCHEMA.json`)))
    for (const field of [`token`, `alternateToken`]) {
      expect(schema.properties[field]).toMatchObject({ type: `string`, editor: `textfield`, isSecret: true })
    }
    expect(schema.properties.label).not.toHaveProperty(`isSecret`)
    expect(schema.required).toEqual([`token`, `label`])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test(`builds an actor without frontmatter and preserves code before later comments`, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `actor-header-`))
  try {
    const entry = path.join(dir, `actors`, `daily-deals.ts`)
    fs.mkdirSync(path.dirname(entry))
    fs.writeFileSync(entry, `const price: number = 42\n/**\n * @title: Not the actor title\n * */\nconsole.log(price)`)
    execFileSync(process.execPath, [path.resolve(__dirname, `../index.js`), `--glob=` + entry], { stdio: `pipe` })
    const dist = path.join(dir, `actors-dist`, `daily-deals`)
    const read = file => fs.readFileSync(path.join(dist, file), `utf8`)
    expect(JSON.parse(read(`package.json`)).name).toBe(`daily-deals`)
    expect(read(`README.md`).trim()).toBe(`# daily-deals`)
    expect(execFileSync(process.execPath, [path.join(dist, `main.js`)], { encoding: `utf8` }).trim()).toBe(`42`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
