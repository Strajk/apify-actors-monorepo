const ID = `no-unsafe-eval`

module.exports = {
  meta: {
    messages: {
      [ID]: `Prefer installing and using safe-eval library instead of native eval`,
    },
    // fixable: "nope",
  },
  create: (context) => ({
    CallExpression (node) {
      if (
        node.callee.name === `eval` &&
                node.arguments[0].type !== `Literal` // allow eval on just literals
      ) {
        context.report({
          node,
          messageId: ID,
        })
      }
    },
  }),
}
