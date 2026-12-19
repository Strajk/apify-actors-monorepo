const ID = `apify-json-fields`

module.exports = {
  meta: {
    messages: {
      [ID]: `Provide required apify.json fields`,
    },
  },
  create: (context) => ({
    CallExpression (node) {
      if (
        false && `TODO`
      ) {
        context.report({
          node,
          messageId: ID,
        })
      }
    },
  }),
}
