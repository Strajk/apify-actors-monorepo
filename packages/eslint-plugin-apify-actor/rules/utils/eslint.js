/**
 * From https://github.com/eslint/eslint/blob/4255f360a9e107dd34fb7bf4f4e0e6a8d340abb6/lib/rules/utils/ast-utils.js#L884
 * Finds the variable by a given name in a given scope and its upper scopes.
 * @param {eslint-scope.Scope} initScope A scope to start find.
 * @param {string} name A variable name to find.
 * @returns {eslint-scope.Variable|null} A found variable or `null`.
 */
function getVariableByName (initScope, name) {
  let scope = initScope

  while (scope) {
    const variable = scope.set.get(name)

    if (variable) {
      return variable
    }

    scope = scope.upper
  }

  return null
}

// From https://github.com/sindresorhus/eslint-plugin-unicorn/blob/1c71ba08bfc133c97d39dcff2310bf5f0ddc2a32/rules/utils/is-same-node.js
function isSameNode (node1, node2) {
  return node1 &&
        node2 &&
        (
          node1 === node2 ||
            // In `babel-eslint` parent.key is not reference of identifier, #444
            // issue https://github.com/babel/babel-eslint/issues/809
            (node1.range[0] === node2.range[0] && node1.range[1] === node2.range[1])
        )
}

/**
 * From https://github.com/sindresorhus/eslint-plugin-unicorn/blob/1c71ba08bfc133c97d39dcff2310bf5f0ddc2a32/rules/utils/is-shadowed.js
 * Finds the eslint-scope reference in the given scope.
 * @param {Object} scope The scope to search.
 * @param {ASTNode} node The identifier node.
 * @returns {Reference|undefined} Returns the found reference or null if none were found.
 */
// eslint-disable-next-line consistent-return
function findReference (scope, node) {
  const references = scope.references
    .filter((reference) => isSameNode(reference.identifier, node))

  if (references.length === 1) {
    return references[0]
  }
}

/**
 * From https://github.com/sindresorhus/eslint-plugin-unicorn/blob/1c71ba08bfc133c97d39dcff2310bf5f0ddc2a32/rules/utils/is-shadowed.js
 * Checks if the given identifier node is shadowed in the given scope.
 * @param {Object} scope The current scope.
 * @param {string} node The identifier node to check
 * @returns {boolean} Whether or not the name is shadowed.
 */
function isShadowed (scope, node) {
  const reference = findReference(scope, node)

  return (
    reference &&
        reference.resolved &&
        reference.resolved.defs.length > 0
  )
}

module.exports = {
  getVariableByName,
  isSameNode,
  isShadowed,
}
