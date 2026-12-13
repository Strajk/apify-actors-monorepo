// Distributions copy local utilities verbatim. Regenerate those copies from source,
// including retained distributions whose retired actor entrypoint is no longer present.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const root = path.resolve(__dirname, '..')
const files = execFileSync('git', ['ls-files', '-z', 'actors-dist'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
for (const file of files) {
  const match = file.match(/^actors-dist\/[^/]+\/(_utils\/.+)$/)
  if (!match) continue
  const source = path.join(root, 'actors', match[1])
  if (!fs.existsSync(source)) continue
  fs.copyFileSync(source, path.join(root, file))
  console.log(`Regenerated ${file}`)
}
