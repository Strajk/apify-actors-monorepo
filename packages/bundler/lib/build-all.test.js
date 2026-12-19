const fs = require(`node:fs`)
const os = require(`node:os`)
const path = require(`node:path`)
const { spawnSync } = require(`node:child_process`)

const root = path.resolve(__dirname, `../../..`)
const manifest = require(path.join(root, `package.json`))
const validActor = `const title: string = "Example"; console.log(title)`

function withActors (sources, check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `build-all-`))
  try {
    fs.mkdirSync(path.join(dir, `actors`))
    fs.mkdirSync(path.join(dir, `packages`))
    fs.symlinkSync(path.join(root, `packages/bundler`), path.join(dir, `packages/bundler`), `dir`)
    fs.writeFileSync(path.join(dir, `package.json`), JSON.stringify({ scripts: manifest.scripts }))
    for (const [file, source] of Object.entries(sources)) {
      fs.writeFileSync(path.join(dir, `actors`, file), source)
    }

    const result = spawnSync(`npm`, [`run`, `bundler:build`], { cwd: dir, encoding: `utf8`, timeout: 15_000 })
    if (result.error) throw result.error
    check(result, name => fs.existsSync(path.join(dir, `actors-dist`, name, `main.js`)))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test(`bulk build stops after the first failing actor`, () => {
  withActors({ 'a-broken.ts': `const = ;`, 'z-valid.ts': validActor }, (result, built) => {
    expect(result.stdout).toContain(`a-broken`)
    expect(result.stderr).toContain(`Syntax Error`)
    expect(result.status).toBe(1)
    expect(built(`z-valid`)).toBe(false)
  })
})

test(`bulk build includes actor paths with spaces`, () => {
  withActors({ 'with space.ts': validActor, 'z-valid.ts': validActor }, (result, built) => {
    expect(result.status).toBe(0)
    expect(built(`with space`)).toBe(true)
    expect(built(`z-valid`)).toBe(true)
  })
})
