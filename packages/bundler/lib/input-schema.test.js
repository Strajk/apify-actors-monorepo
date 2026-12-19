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

test(`offers literal-mode choices without inventing a default or constraining other string inputs`, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `actor-schema-`))
  try {
    const entry = path.join(dir, `actors`, `options.ts`)
    fs.mkdirSync(path.dirname(entry))
    fs.writeFileSync(entry, `
type Input = { mode?: \`TEST\` | 'LIVE', pattern: \`custom-\${string}\` | 'automatic' };
type Output = { status: 'OK' | 'FAILED' };
`)
    execFileSync(process.execPath, [path.resolve(__dirname, `../index.js`), `--file=${entry}`], { stdio: `pipe` })
    const read = file => JSON.parse(fs.readFileSync(path.join(dir, `actors-dist/options`, file)))
    const schema = read(`INPUT_SCHEMA.json`)
    expect(schema.properties.mode).toMatchObject({ type: `string`, editor: `select`, enum: [`TEST`, `LIVE`] })
    expect(schema.properties.mode).not.toHaveProperty(`default`)
    expect(schema.properties.mode).not.toHaveProperty(`prefill`)
    expect(schema.properties.pattern).toMatchObject({ type: `string`, editor: `textfield` })
    expect(schema.required).toEqual([`pattern`])
    const actor = read(`.actor/actor.json`)
    expect(actor.storages.dataset.views.overview.display.columns).toContainEqual(
      expect.objectContaining({ field: `status`, format: `text` }),
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test(`marks declared secret strings and the injected database connection string as secret`, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `actor-schema-`))
  try {
    const entry = path.join(dir, `actors`, `secrets.ts`)
    fs.mkdirSync(path.dirname(entry))
    fs.writeFileSync(entry, `/**
 * @title: Secret inputs
 * @actor.base: hlidac-shopu
 * */
type SecretString = string;
type Input = { token: SecretString, alternateToken?: SecretString, label: string };
`)
    execFileSync(process.execPath, [path.resolve(__dirname, `../index.js`), `--file=${entry}`], { stdio: `pipe` })
    const schema = JSON.parse(fs.readFileSync(path.join(dir, `actors-dist/secrets/INPUT_SCHEMA.json`)))
    for (const field of [`token`, `alternateToken`, `PG_CONNECTION_STRING_NORMALIZED`]) {
      expect(schema.properties[field]).toMatchObject({ type: `string`, editor: `textfield`, isSecret: true })
    }
    for (const field of [`label`, `PG_DATA_TABLE`, `PG_DATA_PRICE_TABLE`]) {
      expect(schema.properties[field]).not.toHaveProperty(`isSecret`)
    }
    expect(schema.required).toEqual([`token`, `label`])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test.each([[`1.2.3`, `24-1.2.3`], [`^1.2.3`, `24`]])(`honors the Playwright template override with dependency %s`, (version, tag) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `actor-template-`))
  try {
    const entry = path.join(dir, `actors`, `browser.ts`)
    fs.mkdirSync(path.dirname(entry))
    fs.writeFileSync(path.join(dir, `actors`, `package.json`), JSON.stringify({ dependencies: { playwright: version } }))
    fs.writeFileSync(entry, `/**
 * @title: Browser actor
 * @dockerfileTemplate: Playwright
 * */
console.log('The browser is created outside this entrypoint')
`)
    execFileSync(process.execPath, [path.resolve(__dirname, `../index.js`), `--file=${entry}`], { stdio: `pipe` })
    const dist = path.join(dir, `actors-dist`, `browser`)
    expect(fs.readFileSync(path.join(dist, `Dockerfile`), `utf8`).split(`\n`)[0]).toBe(`FROM apify/actor-node-playwright-firefox:${tag}`)
    expect(JSON.parse(fs.readFileSync(path.join(dist, `apify.json`))).defaultRunOptions.memoryMbytes).toBe(4096)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

// Apify images run as `myuser`, but `COPY package.json` leaves the file owned by root.
// Installing a named package rewrites package.json, which fails the image build with EACCES.
test.each([`Basic`, `Cheerio`, `Puppeteer`, `Playwright`])(`the %s Dockerfile installs only the declared dependencies`, template => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `actor-template-`))
  try {
    const entry = path.join(dir, `actors`, `docker.ts`)
    fs.mkdirSync(path.dirname(entry))
    fs.writeFileSync(path.join(dir, `actors`, `package.json`), JSON.stringify({ dependencies: { playwright: `1.2.3` } }))
    fs.writeFileSync(entry, `/**
 * @title: Docker actor
 * @dockerfileTemplate: ${template}
 * */
console.log('Template only')
`)
    execFileSync(process.execPath, [path.resolve(__dirname, `../index.js`), `--file=${entry}`], { stdio: `pipe` })
    const dockerfile = fs.readFileSync(path.join(dir, `actors-dist`, `docker`, `Dockerfile`), `utf8`)
    expect(dockerfile.match(/npm install[^\n\\]*/g)).toEqual([`npm install --only=prod --no-optional`])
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
    expect(JSON.parse(read(`.actor/actor.json`))).toEqual({
      actorSpecification: 1,
      name: `daily-deals`,
      title: `daily-deals`,
      version: `0.1.0`,
    })
    expect(read(`README.md`).trim()).toBe(`# daily-deals`)
    expect(execFileSync(process.execPath, [path.join(dist, `main.js`)], { encoding: `utf8` }).trim()).toBe(`42`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
