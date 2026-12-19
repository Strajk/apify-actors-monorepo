const path = require(`path`)
const { importModules } = require(`./utils`)

module.exports = {
  rules: importModules(path.resolve(__dirname, `rules`)),
  // TODO: Export recommended config
  // configs: {
  //     recommended: {
  //         parserOptions: {
  //             ecmaVersion: 2021,
  //         },
  //         plugins: [
  //             '@apify/apify-actor',
  //         ],
  //         rules: {
  //             '@apify/apify-actor/no-get-value-input': 'error',
  //             '@apify/apify-actor/no-import-provided-libs': 'error',
  //             '@apify/apify-actor/no-forbidden-node-internals': 'error',
  //             '@apify/apify-actor/no-unsafe-eval': 'error',
  //             '@apify/apify-actor/prefer-apify-sdk-sleep': 'error',
  //             '@apify/apify-actor/prefer-apify-sdk-log': 'off',
  //             '@apify/apify-actor/no-secrets': 'error',
  //         },
  //     },
  // },
}
