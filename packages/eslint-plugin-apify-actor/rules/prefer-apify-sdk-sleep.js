/* eslint-disable no-unused-vars */
const ID = `prefer-apify-sdk-sleep`

module.exports = {
  meta: {
    messages: {
      [ID]: `Prefer using \`await Apify.sleep(ms)\` over custom implementation`,
    },
    // fixable: "nope",
  },
  create: (context) => ({
    CallExpression (node) {
      // TODO
    },
  }),
}
