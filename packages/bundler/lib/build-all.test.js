const fs = require(`node:fs`)
const os = require(`node:os`)
const path = require(`node:path`)
const { execFileSync, spawnSync } = require(`node:child_process`)

const root = path.resolve(__dirname, `../../..`)
const manifest = require(path.join(root, `package.json`))
const validActor = `const title: string = "Example"; console.log(title)`

function withFiles (files, check, untracked = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `build-all-`))
  try {
    fs.mkdirSync(path.join(dir, `actors`))
    fs.mkdirSync(path.join(dir, `packages`))
    fs.symlinkSync(path.join(root, `packages/bundler`), path.join(dir, `packages/bundler`), `dir`)
    fs.writeFileSync(path.join(dir, `package.json`), JSON.stringify({ scripts: manifest.scripts }))
    for (const [file, source] of Object.entries(files)) {
      const target = path.join(dir, file)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, source)
    }
    execFileSync(`git`, [`init`, `--quiet`], { cwd: dir })
    const tracked = Object.keys(files).filter(file => !untracked.includes(file))
    if (tracked.length) execFileSync(`git`, [`add`, `--force`, `--`, ...tracked], { cwd: dir })

    const result = spawnSync(`npm`, [`run`, `bundler:build`], { cwd: dir, encoding: `utf8`, timeout: 15_000 })
    if (result.error) throw result.error
    check(result, name => {
      const output = path.join(dir, `actors-dist`, name, `main.js`)
      return fs.existsSync(output) ? fs.readFileSync(output, `utf8`) : null
    })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test(`bulk build ignores untracked actor drafts`, () => {
  const draft = `actors/a-draft.ts`
  withFiles({ [draft]: `const = ;`, 'actors/z-valid.ts': validActor }, (result, output) => {
    expect(result.status).toBe(0)
    expect(output(`a-draft`)).toBeNull()
    expect(output(`z-valid`)).toContain(`Example`)
  }, [draft])
})

test(`bulk build stops after the first failing actor`, () => {
  withFiles({ 'actors/a-broken.ts': `const = ;`, 'actors/z-valid.ts': validActor }, (result, output) => {
    expect(result.stdout).toContain(`a-broken`)
    expect(result.stderr).toContain(`Syntax Error`)
    expect(result.status).toBe(1)
    expect(output(`z-valid`)).toBeNull()
  })
})

test(`bulk build treats actor paths with spaces and glob characters literally`, () => {
  withFiles({ 'actors/with [space].ts': validActor, 'actors/z-valid.ts': validActor }, (result, output) => {
    expect(result.status).toBe(0)
    expect(output(`with [space]`)).toContain(`Example`)
    expect(output(`z-valid`)).toContain(`Example`)
  })
})

test.each([
  [`invalid TypeScript`, { 'actors/example.ts': `const = ;` }, `Syntax Error`],
  [`an unresolved dependency`, { 'actors/example.ts': `import './missing.js'` }, `Cannot resolve local import`],
  [`an undeclared package`, { 'actors/example.ts': `import 'example-dep'` }, `Declare a version for example-dep`],
  [`a wildcard version`, {
    'actors/example.ts': `import 'example-dep'`,
    'actors/package.json': JSON.stringify({ dependencies: { 'example-dep': `*` } }),
  }, `Declare a version for example-dep`],
  [`an invalid manifest`, { 'actors/package.json': `{` }, `SyntaxError`],
])(`bulk build preserves the previous distribution with %s`, (_name, invalidFiles, error) => {
  const previous = `console.log("previous build")\n`
  withFiles({
    'actors/example.ts': validActor,
    'actors-dist/example/main.js': previous,
    ...invalidFiles,
  }, (result, output) => {
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(error)
    expect(output(`example`)).toBe(previous)
  })
})

test(`bulk build fails when no actor sources match`, () => {
  withFiles({}, result => {
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(`No actor sources matched`)
  })
})
