const isSecret = require(`./utils/isSecret`)

const ID = `no-secrets`

function check (value, node, context) {
  if (typeof value !== `string`) return
  const words = value.split(` `)
  words.forEach((word) => {
    if (isSecret(word)) {
      context.report({
        data: { word },
        messageId: ID,
        node,
      })
    }
  })
}

module.exports = {
  meta: {
    messages: {
      // eslint-disable-next-line max-len
      [ID]: `This looks like a secret token, which should not be in a codebase. If you are sure it is not a secret, instruct ESLint do disable checking this line`,
    },
  },
  create: (context) => ({
    Literal (node) {
      const { value } = node
      check(value, node, context)
    },
    TemplateElement (node) {
      const value = node.value?.cooked
      check(value, node, context)
    },
  }),
}
