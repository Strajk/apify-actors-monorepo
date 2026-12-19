const path = require(`path`)
const fs = require(`fs`)
const inspector = require(`inspector`)
const fastGlob = require(`fast-glob`)
const swc = require(`@swc/core`)
const { fieldDocs } = require(`./lib/field-docs`)
const { toSafeName } = require(`@apify-actors-monorepo/shared/utils.cjs`)
const deps = require(`./lib/deps`)
const { collectOutput, outputManifest, stringChoices } = require(`./lib/output-schema`)
const argv = require(`minimist`)(process.argv.slice(2))

// Handle input/args
// ===
let glob = argv.glob
if (!argv.file && !glob) {
  if (isInDebugMode()) {
    glob = findLastModified(`../../actors/*.ts`)
    console.log(`🧠 Started in Debug mode -> using most recently modified file: ${glob}`)
  } else {
    console.log(`🧠 Started without glob arg -> running on all files`)
    glob = `actors/*.ts`
  }
}

const actorHeader = /^\s*\/\*\*\r?\n([\s\S]*?)\*\//

function readHeader (source, title) {
  const header = { title, version: `0.1`, buildTag: `latest`, env: null }
  const lines = source.match(actorHeader)?.[1].split(/\r?\n/).slice(0, -1) ?? []
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^ \* @([\w.]+): (.+)$/)
    if (!match) continue
    const [, key, value] = match
    if (value === `>` || value === `|`) {
      const body = []
      while (i + 1 < lines.length && !lines[i + 1].startsWith(` * @`)) {
        body.push(lines[++i].slice(5))
      }
      header[key] = body.join(value === `|` ? `\n` : `  \n`)
    } else if (value === `true` || value === `false`) {
      header[key] = value === `true`
    } else {
      header[key] = value
    }
  }
  header.name ||= toSafeName(header.title)
  return header
}

function collectTypes (source) {
  const types = new Map()
  const program = swc.parseSync(source, { syntax: `typescript` })
  for (const statement of program.body) {
    const node = statement.declaration ?? statement
    if (node.type === `TsTypeAliasDeclaration`) types.set(node.id.value, node.typeAnnotation)
    if (node.type === `TsEnumDeclaration`) types.set(node.id.value, node)
  }
  return types
}

function collectInput (types, bytes) {
  const input = types.get(`Input`)
  if (input && input.type !== `TsTypeLiteral`) throw new Error(`[Bundler] Input must describe an object`)
  const properties = Object.create(null)
  const required = []
  for (const member of input?.members ?? []) {
    const key = member.key.value
    const { title, description = ``, example } = fieldDocs(bytes, member.span, key)
    const type = member.typeAnnotation.typeAnnotation
    const schema = inputField(type, key, example, types, bytes)
    properties[key] = { title, description, ...schema }
    if (key === `debug`) {
      properties[key].description = `Debug mode prints more logs, disables concurrency and other optimizations.`
      properties[key].default = false
    }
    // Apify treats false as missing on a required checkbox.
    if (!member.optional && schema.type !== `boolean`) required.push(key)
  }
  return { properties, required }
}

// Main logic
// ===
;(async () => { // TODO: Top-level await
  const filePaths = argv.file ? [argv.file] : fastGlob.sync(glob)
  if (!filePaths.length) throw new Error(`[Bundler] No actor sources matched: ${glob}`)
  for (const filePath of filePaths) {
    const filePathNoExtension = filePath.replace(/\.\w+$/, ``)
    const fileBasenameNoExtension = path.basename(filePath).replace(/\.\w+$/, ``)
    console.log(`[Bundler] "${fileBasenameNoExtension}" processing...`)

    const distDir = path.resolve(
      path.dirname(filePath) + `-dist`, // `../actors-dist`
      fileBasenameNoExtension, // `foo.{js|mjs|ts}` -> `foo`
    )

    const srcRaw = fs.readFileSync(filePath, `utf8`)
    const bytes = Buffer.from(srcRaw)
    const types = collectTypes(srcRaw)
    const collector = readHeader(srcRaw, fileBasenameNoExtension)
    Object.assign(collector, deps(path.resolve(filePath), path.resolve(__dirname, `../..`, `actors`)))
    collector.Input = collectInput(types, bytes)
    collector.formats = Object.create(null)
    collector.Output = collectOutput(types, bytes, collector.formats)

    // 💾 package.json
    const actorManifestPath = path.join(path.dirname(filePath), `package.json`)
    const actorDependencies = fs.existsSync(actorManifestPath) ? JSON.parse(fs.readFileSync(actorManifestPath, `utf8`)).dependencies ?? {} : {}
    const template = determineActorMetas(srcRaw, collector.dockerfileTemplate, actorDependencies.playwright)
    collector.dockerfile ||= template.dockerfile
    collector.defaultRunOptions ||= template.defaultRunOptions
    collector.crawlerName ||= template.crawlerName
    const packageJsonDependencies = Object.fromEntries(collector.npmDeps.map(dependency => {
      const version = actorDependencies[dependency]
      if (typeof version !== `string` || [``, `*`, `latest`].includes(version.trim())) {
        throw new Error(`[Bundler] Declare a version for ${dependency} in ${actorManifestPath} (not * or latest)`)
      }
      return [dependency, version]
    }))

    const packageJson = {
      name: collector.name,
      description: collector.description,
      type: `module`,
      scripts: {
        start: `node ./main.js`,
        "push-to-apify-platform": `npx apify push`,
      },
      dependencies: packageJsonDependencies,
      // My convention, not standard!
      apify: {
        title: collector.title,
        description: collector.description,

        isPublic: collector[`apify.isPublic`] ?? false,
        isDeprecated: collector[`apify.isDeprecated`] ?? false,
        // issuesEnabled: collector[`apify.issuesEnabled`] ?? true, // This option was removed from platform
        isAnonymouslyRunnable: collector[`apify.isAnonymouslyRunnable`] ?? true,
        notice: collector[`apify.notice`] ?? ``,

        pictureUrl: ``,
        seoTitle: collector[`apify.seoTitle`] ?? ``,
        seoDescription: collector[`apify.seoDescription`] ?? ``,
        // TODO: Validate with `const ACTOR_CATEGORIES`
        categories: collector[`apify.categories`]?.split(`,`)?.map(x => x.trim()) ?? null,
      },
    }
    // 💾 Dockerfile
    const dockerfile = collector.dockerfile
    if (!dockerfile) throw new Error(`[Bundler] Dockerfile template not found`)
    const dockerfileLines = dockerfile.split(`\n`)
    const lineWithFrom = dockerfileLines.findIndex((line) => line.startsWith(`FROM`))
    if (collector.dockerfileAfterFrom) {
      dockerfileLines.splice(lineWithFrom + 1, 0, collector.dockerfileAfterFrom)
      // TODO: Improve as needed
    }
    const mainWithoutFrontmatter = srcRaw.replace(actorHeader, ``).trim()
    // SWC already powers schema extraction; use it for compilation too.
    const { code: dist } = swc.transformSync(mainWithoutFrontmatter, {
      filename: filePath,
      jsc: { parser: { syntax: `typescript` }, target: `es2022` },
      module: { type: `es6` },
    })

    const output = outputManifest(collector)

    // Keep the previous build until dependency resolution and compilation succeed.
    ensureDirSync(distDir, { purgeContent: true })
    fs.writeFileSync(
      path.join(distDir, `package.json`),
      JSON.stringify(packageJson, null, 2),
    )

    fs.writeFileSync(
      path.join(distDir, `Dockerfile`),
      dockerfileLines.join(`\n`),
    )

    // 💾 apify.json (Apify Actor manifest)
    const apifyJson = {
      name: collector.name,
      version: collector.version,
      buildTag: collector.buildTag,
      env: collector.env,
      defaultRunOptions: collector.defaultRunOptions,
    }
    fs.writeFileSync(
      path.resolve(distDir, `apify.json`),
      JSON.stringify(apifyJson, null, 2),
    )

    // Write the Actor manifest even if no dataset view is declared.
    const actorJson = {
      actorSpecification: 1,
      name: collector.name,
      title: collector.title,
      description: collector.description,
      version: collector.version + `.0`,
      ...output,
    }
    ensureDirSync(path.resolve(distDir, `.actor`))

    fs.writeFileSync(
      path.resolve(distDir, `.actor`, `actor.json`),
      JSON.stringify(actorJson, null, 2),
    )

    // 💾 .actor/logo.png
    // if sibling file with png extension exists, use it
    const maybeImagePath = filePathNoExtension + `.png`
    if (fs.existsSync(maybeImagePath)) {
      fs.copyFileSync(path.resolve(maybeImagePath), path.resolve(distDir, `.actor`, `logo.png`))
    } else {
      console.warn(`[Bundler] actor has no image – not a problem, just letting you know`)
    }

    // 💾 README.md
    let readmeMd = stripIndent(`
      # ${collector.title}
      
      ${collector.readme ?? collector.description ?? ``}
    `)

    if (collector[`apify.proxyAllow`]) {
      readmeMd += `\n\n`
      readmeMd += stripIndent(`
        🤖🚫 **BEWARE**: Requires access to "${collector[`apify.proxyAllow`]}" proxy group. 
      `)
    }

    if (collector.Output) {
      const { properties, required = [] } = collector.Output
      const outputInMd = Object.entries(properties).map(([key, field]) => {
        const type = Array.isArray(field.type) ? field.type.join(` | `) : field.type
        const optional = required.includes(key) ? `` : ` (optional)`
        const description = field.description ? ` — ${field.description}` : ``
        const example = field.example === undefined ? `` : ` (e.g. \`${field.example}\`)`
        return `* **${key}** \`${type}\`${optional}${description}${example}`
      }).join(`\n`)
      readmeMd += `\n\n## Dataset fields\n\n${outputInMd}`
    }
    fs.writeFileSync(
      path.resolve(distDir, `README.md`),
      readmeMd,
    )

    // 💾 INPUT_SCHEMA.json
    const { properties: inputSchemaProperties, required: inputSchemaRequired } = collector.Input

    inputSchemaProperties[`APIFY_USE_MEMORY_REQUEST_QUEUE`] = {
      sectionCaption: `Advanced`,
      sectionDescription: `Advanced options, use only if you know what you're doing.`,

      title: `Use in-memory request queue instead of the native one`,
      description: `An in-memory queue can reduce costs. Queued requests are lost if the run restarts.`,
      type: `boolean`,
      default: false,
      editor: `checkbox`,
    }

    // TODO: Refactor! This is very specific!
    if (collector[`actor.base`] === `hlidac-shopu`) {
      inputSchemaProperties[`APIFY_DONT_STORE_IN_DATASET`] = {
        title: `Don't store in dataset`,
        description: `If set to true, the actor will not store the results in the default dataset. Useful when using alternative storage, like own database`,
        type: `boolean`,
        default: false,
        editor: `checkbox`,
      }
      inputSchemaProperties[`PG_CONNECTION_STRING_NORMALIZED`] = {
        title: `Postgres connection string for normalized data`,
        description: `If set, actor will store normalized data in Postgres database in PG_DATA_TABLE and PG_DATA_PRICE_TABLE tables`,
        type: `string`,
        editor: `textfield`,
        isSecret: true,
      }
      inputSchemaProperties[`PG_DATA_TABLE`] = {
        title: `Postgres table name for product data`,
        description: `Table name for storing product name, url, image, ...`,
        type: `string`,
        editor: `textfield`,
      }
      inputSchemaProperties[`PG_DATA_PRICE_TABLE`] = {
        title: `Postgres table name for price data`,
        description: `Table name for storing price, original price, stock status, ...`,
        type: `string`,
        editor: `textfield`,
      }
    }
    const inputSchemaJson = {
      // TODO:
      // "$schema": `https://github.com/apify/apify-shared-js/blob/master/packages/input_schema/src/schema.json`,
      title: collector.title,
      description: collector.description,
      type: `object`,
      schemaVersion: 1,
      properties: inputSchemaProperties,
      required: inputSchemaRequired,
    }
    fs.writeFileSync(
      path.resolve(distDir, `INPUT_SCHEMA.json`),
      JSON.stringify(inputSchemaJson, null, 2),
    )

    // 💾 local dependencies
    // e.g. ['_utils/stats.js']
    collector.localDeps.forEach((dep) => {
      // `../../actors/_utils/common.js -> `_utils/common.js`
      // const depRelativeToActorsRoot = path.relative(`../../actors`, dep) // this suddenly stopped working :(
      const depRelativeToActorsRoot = dep.replace(`../../actors/`, ``)
      const src = path.resolve(__dirname, `../../actors`, depRelativeToActorsRoot)
      const dst = path.resolve(distDir, depRelativeToActorsRoot)
      // console.log(`Copying ${src} to ${dst}`)
      fs.cpSync(src, dst)
    })

    // 💾 main.js
    fs.writeFileSync(
      path.resolve(distDir, `main.js`),
      dist,
    )

    console.log(`[Bundler] "${fileBasenameNoExtension}" done!`)

    fs.writeFileSync(path.resolve(
      path.dirname(filePath), // `../actors`
      fileBasenameNoExtension + // `foo.{js|mjs|ts}` -> `foo`
      `.collector.json`,
    ), JSON.stringify(collector, null, 2))
  }
})()

function inputField (type, key, example, types, bytes) {
  if (type.type === `TsUnionType`) {
    const values = type.types.filter(t => t.kind !== `null` && t.kind !== `undefined`)
    if (values.length === 1) return inputField(values[0], key, example, types, bytes)
    if (values.every(t => t.type === `TsLiteralType`)) {
      const choices = stringChoices(values)
      return choices ? { type: `string`, editor: `select`, enum: choices } : { type: `string`, editor: `textfield` }
    }
  }

  const ref = type.typeName?.value
  if (ref === `SecretString`) return { type: `string`, editor: `textfield`, isSecret: true }
  const declaration = types.get(ref)
  if (declaration?.type === `TsEnumDeclaration`) {
    const values = stringChoices(declaration.members)
    if (!values) throw new Error(`[Bundler] Expected a string enum for Input.${key}`)
    const enumTitles = declaration.members.map(({ span }, i) => {
      const comment = bytes.toString(`utf8`, span.end - 1).match(/^,?[ \t]*\/\/ @title: (.+)/)
      return comment?.[1].trim() ?? values[i]
    })
    return { type: `string`, editor: `select`, default: values[0], prefill: values[0], enum: values, enumTitles }
  }
  if (type.type === `TsArrayType` || type.type === `TsTupleType`) {
    const item = type.elemType ?? type.elemTypes[0]?.ty
    if (key === `urls` && item?.members?.some(member => member.key?.value === `url`)) {
      return { type: `array`, editor: `requestListSources`, prefill: [{ url: example }] }
    }
    return { type: `array`, editor: `stringList` }
  }
  if (type.kind === `object` || type.type === `TsTypeLiteral` || ref === `Record`) {
    if (key === `proxyConfiguration`) {
      const proxy = { useApifyProxy: true, apifyProxyGroups: [`RESIDENTIAL`] }
      return {
        title: `Proxy configuration`,
        description: `Select proxies to be used by your actor.`,
        type: `object`, editor: `proxy`, default: proxy, prefill: proxy,
      }
    }
    return { type: `object`, editor: `json` }
  }
  switch (type.kind) {
    case `string`: return { type: `string`, editor: `textfield` }
    case `boolean`: return { type: `boolean`, editor: `checkbox` }
    case `number`: return { type: `number`, editor: `number` }
    default: throw new Error(`[Bundler] Unsupported type at Input.${key}`)
  }
}

function determineActorMetas (rawContent, dockerfileTemplate, playwrightVersion) {
  const defaultRunOptions = {
    build: `latest`,
    timeoutSecs: 3600,
    memoryMbytes: 1024,
  }

  const crawlerName = dockerfileTemplate ?? rawContent.match(/new (\w+)Crawler\(/)?.[1]
  if (!crawlerName) {
    console.warn(`Could not determine crawler type`)
    return {
      template: `getting_started_node`, // -> low memory
      dockerfile: stripIndent(`
          FROM apify/actor-node:24
          
          COPY package.json ./
          
          RUN npm --quiet set progress=false \\
            && npm install --only=prod --no-optional \\
            && (npm list --only=prod --no-optional --all || true)
          
          COPY . ./        
        `),
    }
  }

  switch (crawlerName) {
    case `Basic`:
    default:
      return {
        crawlerName: `Basic`,
        defaultRunOptions,
        // TODO: Same as Cheerio, is that correct?
        dockerfile: stripIndent(`
          FROM apify/actor-node:24
          
          COPY package.json ./
          
          RUN npm --quiet set progress=false \\
            && npm install --only=prod --no-optional
          
          COPY . ./        
        `),
      }
    case `Cheerio`:
      return {
        crawlerName: `Cheerio`,
        defaultRunOptions,
        dockerfile: stripIndent(`
          FROM apify/actor-node:24
          
          COPY package.json ./
          
          RUN npm --quiet set progress=false \\
            && npm install --only=prod --no-optional
          
          COPY . ./        
        `),
      }
    case `Puppeteer`:
      return {
        crawlerName: `Puppeteer`,
        defaultRunOptions: { ...defaultRunOptions, memoryMbytes: 4096 },
        dockerfile: stripIndent(`
          FROM apify/actor-node-puppeteer-chrome:24
          
          COPY package.json ./
          
          RUN npm --quiet set progress=false \\
            && npm install --only=prod --no-optional
          
          COPY . ./
        `),
      }
    case `Playwright`: {
      // Firefox binaries are tied to the Playwright release, not to Node alone.
      const tag = /^\d+\.\d+\.\d+$/.test(playwrightVersion) ? `24-${playwrightVersion}` : `24`
      return {
        crawlerName: `Playwright`,
        defaultRunOptions: { ...defaultRunOptions, memoryMbytes: 4096 },
        // OPINION WARNING: Using Firefox!
        // TODO: Allow specifying browser
        dockerfile: stripIndent(`
          FROM apify/actor-node-playwright-firefox:${tag}
          
          COPY package.json ./
          
          RUN npm --quiet set progress=false \\
            && npm install --only=prod --no-optional
          
          COPY . ./
        `),
      }
    }
  }
}

function ensureDirSync (dir, { purgeContent = false } = {}) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  if (purgeContent) {
    // Don't just delete the directory, cause it would confuse e.g. the terminal
    const files = fs.readdirSync(dir)
    for (const file of files) fs.rmSync(path.join(dir, file), { recursive: true })
  }
}

function stripIndent (string) {
  // TODO: Template literals/fn
  // TODO: Reuse from common tags
  const trimmed = string.trim()
  const lines = trimmed.split(`\n`)
  const contentLine = lines[1] ?? lines[0]
  const indent = contentLine.match(/^\s*/)[0]
  return trimmed.replace(new RegExp(`^${indent}`, `gm`), ``)
}

function isInDebugMode () {
  return inspector.url() !== undefined
}

function findLastModified (dir) {
  const filePaths = fastGlob.sync(dir, { cwd: process.cwd() })
  let lastModifiedTime = 0
  let lastModifiedFilePath
  filePaths.forEach((curFilePath) => {
    const mtime = fs.statSync(curFilePath).mtimeMs // mtimeMs = modified time in milliseconds
    if (mtime > lastModifiedTime) {
      lastModifiedTime = mtime
      lastModifiedFilePath = curFilePath
    }
  })
  return lastModifiedFilePath
}
