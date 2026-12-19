const utils = require(`./utils/eslint`)

const ID = `prefer-apify-sdk-log`

// Simplified version of https://github.com/eslint/eslint/blob/master/lib/rules/no-console.js
module.exports = {
  meta: {
    messages: {
      [ID]: `Prefer using Apify SDK's \`log()\` over console.log, see https://sdk.apify.com/docs/api/log`,
    },
    // fixable: "nope",
  },
  create: (context) => {
    /**
         * Checks whether the given reference is 'console' or not.
         * @param {eslint-scope.Reference} reference The reference to check.
         * @returns {boolean} `true` if the reference is 'console'.
         */
    function isConsole (reference) {
      const id = reference.identifier
      return id && id.name === `console`
    }

    /**
         * Reports the given reference as a violation.
         * @param {eslint-scope.Reference} reference The reference to report.
         * @returns {void}
         */
    function report (reference) {
      const node = reference.identifier.parent

      context.report({
        node,
        loc: node.loc,
        messageId: ID,
      })
    }

    return {
      'Program:exit': function () { // eslint-disable-line func-names
        const scope = context.sourceCode.getScope(context.sourceCode.ast)
        const consoleVar = utils.getVariableByName(scope, `console`)

        /*
         * 'scope.through' includes all references to undefined
         * variables. If the variable 'console' is not defined, it uses
         * 'scope.through'.
         */
        const references = consoleVar
          ? consoleVar.references
          : scope.through.filter(isConsole)

        references.forEach(report)
      },
    }
  },
}
