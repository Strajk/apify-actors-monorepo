const ID = `no-import-provided-libs`

const LIBS = [
  `cheerio`,
  `puppeteer`,
]

module.exports = {
  meta: {
    messages: {
      [ID]: `Prefer using included libs over importing them`,
    },
    // fixable: "nope",
  },
  create: (context) => ({
    // `import`
    ImportDeclaration (node) {
      if (LIBS.includes(node.source.value)) {
        context.report({
          node,
          messageId: ID,
        })
      }
      // TODO: Reconsider
      // node.specifiers.forEach(specifier => {
      //   if (
      //     (
      //       specifier.type === 'ImportDefaultSpecifier' ||
      //       specifier.type === 'ImportNamespaceSpecifier'
      //     ) &&
      //     specifier.local.type === 'Identifier' &&
      //     LIBS.includes(specifier.local.name)
      //   ) {
      //     context.report({node, messageId: ID});
      //   }
      // });
    },

    CallExpression (node) {
      // `require`
      if (
        node.callee.type === `Identifier` &&
                node.callee.name === `require`
      ) {
        const arg = node.arguments[0]

        if (
          arg &&
                    arg.type === `Literal` &&
                    LIBS.includes(arg.value)
        ) {
          context.report({
            node,
            messageId: ID,
          })
        }
      }

      // TODO: Enable in the future
      // if (node.callee.type === 'Import') {
      //   const arg = node.arguments[0];
      //   if (
      //     arg.type === 'Literal' &&
      //     LIBS.includes(arg.value)
      //   ) {
      //     context.report({node, messageId: ID});
      //   }
      // }
    },
  }),
}
