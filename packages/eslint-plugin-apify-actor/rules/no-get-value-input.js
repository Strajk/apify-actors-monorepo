module.exports = {
  meta: {
    type: `suggestion`,
    messages: {
      'no-get-value-input': `Prefer \`Actor.getInput()\` over reading the INPUT storage key`,
    },
    schema: [],
    fixable: `code`,
  },
  create: (context) => ({
    CallExpression (node) {
      const { callee, arguments: args } = node
      const argument = args[0]
      const value = argument?.type === `Literal` ? argument.value
        : argument?.type === `TemplateLiteral` && !argument.expressions.length ? argument.quasis[0].value.cooked : undefined
      if (
        callee.type !== `MemberExpression` || callee.computed ||
        callee.object.type !== `Identifier` || ![`Actor`, `Apify`].includes(callee.object.name) ||
        callee.property.name !== `getValue` || args.length !== 1 || value !== `INPUT`
      ) return
      context.report({
        node: callee.property,
        messageId: `no-get-value-input`,
        fix: fixer => [
          fixer.replaceText(callee.property, `getInput`),
          fixer.remove(argument),
        ],
      })
    },
  }),
}
