// Inspired by https://github.com/sindresorhus/eslint-plugin-unicorn/blob/fdd96cb8846ac7d3c350d70b063058d44a48b8e9/rules/new-for-builtins.js

const { isShadowed } = require(`./utils/eslint`)

const messages = {
  enforce: `Use \`new {{name}}()\` instead of \`{{name}}()\`.`,
  disallow: `Use \`{{name}}()\` instead of \`new {{name}}()\`.`,
}

const enforceNew = new Set([])
const disallowNew = new Set([])

module.exports = {
  meta: {
    messages,
    fixable: `code`,
  },
  create: (context) => ({
    CallExpression: (node) => {
      const { callee } = node
      const { name } = callee

      if (enforceNew.has(name) && !isShadowed(context.sourceCode.getScope(node), callee)) {
        context.report({
          node,
          messageId: `enforce`,
          data: { name },
          fix: (fixer) => fixer.insertTextBefore(node, `new `),
        })
      }
    },
    NewExpression: (node) => {
      const { callee } = node
      const { name } = callee

      if (disallowNew.has(name) && !isShadowed(context.sourceCode.getScope(node), callee)) {
        context.report({
          node,
          messageId: `disallow`,
          data: { name },
          fix: (fixer) => fixer.removeRange([
            node.range[0],
            node.callee.range[0],
          ]),
        })
      }
    },

  }),
}
