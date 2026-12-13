const fs = require(`node:fs`)
const path = require(`node:path`)
const { isBuiltin } = require(`node:module`)
const { parseSync } = require(`@swc/core`)

// We need direct package names and local files, not a walk through package internals.
// Resolving npm declarations as JavaScript broke packages with modern exports maps.
module.exports = function deps (entry, cwd = path.dirname(entry)) {
  const npmDeps = new Set(), localDeps = new Set(), visited = new Set()
  function walk (file) {
    if (visited.has(file)) return
    visited.add(file)
    if (!/\.[cm]?[jt]sx?$/.test(file)) return
    const ast = parseSync(fs.readFileSync(file, `utf8`), {
      syntax: /\.tsx?$/.test(file) ? `typescript` : `ecmascript`,
      tsx: file.endsWith(`.tsx`), jsx: file.endsWith(`.jsx`),
    })
    function dependency (source) {
      if (isBuiltin(source)) return
      if (!source.startsWith(`.`)) {
        npmDeps.add(source.startsWith(`@`) ? source.split(`/`).slice(0, 2).join(`/`) : source.split(`/`)[0])
        return
      }
      const absolute = path.resolve(path.dirname(file), source)
      const candidates = [absolute, ...[`.js`, `.ts`, `.mjs`, `.cjs`, `/index.js`, `/index.ts`].map(ext => absolute + ext)]
      const local = candidates.find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile())
      if (!local) throw new Error(`Cannot resolve local import "${source}" in ${file}`)
      if (local.endsWith(`.d.ts`)) return
      localDeps.add(path.relative(cwd, local))
      walk(local)
    }
    function visit (node) {
      if (!node || typeof node !== `object`) return
      if (Array.isArray(node)) return node.forEach(visit)
      if (node.typeOnly) return
      if (node.type === `ImportDeclaration` || node.type === `ExportAllDeclaration` || node.type === `ExportNamedDeclaration`) {
        if (node.source && (!node.specifiers?.length || node.specifiers.some(spec => !spec.isTypeOnly))) dependency(node.source.value)
        return
      }
      if (node.type === `CallExpression` && (node.callee?.value === `require` || node.callee?.type === `Import`)) {
        const argument = node.arguments[0]?.expression
        if (argument?.type === `StringLiteral`) dependency(argument.value)
      }
      Object.values(node).forEach(visit)
    }
    visit(ast)
  }
  walk(path.resolve(entry))
  localDeps.delete(path.relative(cwd, path.resolve(entry)))
  return { localDeps: [...localDeps], npmDeps: [...npmDeps] }
}
