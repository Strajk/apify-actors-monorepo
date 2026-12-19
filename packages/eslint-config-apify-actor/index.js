import js from '@eslint/js'
import stylistic from '@stylistic/eslint-plugin'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import promise from 'eslint-plugin-promise'
import unicorn from 'eslint-plugin-unicorn'
import apifyActor from '@apify/eslint-plugin-apify-actor'

const actorRules = {
  '@apify/apify-actor/no-get-value-input': `error`,
  '@apify/apify-actor/no-forbidden-node-internals': `error`,
  '@apify/apify-actor/prefer-apify-sdk-sleep': `error`,
  '@apify/apify-actor/prefer-apify-sdk-log': `warn`,
  '@apify/apify-actor/no-secrets': `error`,
}

export default [
  js.configs.recommended,
  {
    files: [`**/*.{js,cjs,mjs,ts}`],
    languageOptions: { globals: globals.node },
    plugins: { '@apify/apify-actor': apifyActor, '@stylistic': stylistic, promise, unicorn },
    rules: {
      ...actorRules,
      ...promise.configs.recommended.rules,
      'promise/prefer-await-to-callbacks': `error`,
      'unicorn/better-regex': `error`,
      'unicorn/new-for-builtins': `error`,
      'default-case-last': `error`,
      'no-debugger': `warn`,
      'no-void': `off`,
      '@stylistic/quotes': [`error`, `backtick`],
    },
  },
  {
    files: [`**/*.ts`],
    languageOptions: { parser: tseslint.parser, parserOptions: { projectService: true } },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      'no-undef': `off`,
      'no-unused-vars': `off`,
      '@typescript-eslint/no-unused-vars': `error`,
      '@typescript-eslint/no-floating-promises': `error`,
      '@typescript-eslint/no-misused-promises': `error`,
      '@typescript-eslint/promise-function-async': `error`,
      '@typescript-eslint/return-await': `error`,
    },
  },
  {
    files: [`**/*.test.js`, `**/*.node-test.{js,cjs}`],
    languageOptions: { globals: globals.jest },
    rules: Object.fromEntries(Object.keys(actorRules).map(rule => [rule, `off`])),
  },
]
