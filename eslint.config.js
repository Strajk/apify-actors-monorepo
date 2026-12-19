import js from '@eslint/js'
import stylistic from '@stylistic/eslint-plugin'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import apifyActor from './packages/eslint-plugin-apify-actor/index.js'

export default [
  {
    // Lint source, not generated actors, cloned projects or runtime storage.
    ignores: [
      `**/node_modules/**`, `**/.venv/**`, `**/venv/**`, `**/coverage/**`,
      `**/storage/**`, `**/apify_storage/**`, `**/*.storage/**`,
      `.*/**`, `private/**`,
      `actors-dist/**`, `testground/dependants/projects/**`,
      `actors/*.js`, `!actors/*.test.js`, `!actors/*.node-test.js`,
      `sniffer/*.js`,
    ],
  },
  js.configs.recommended,
  {
    files: [`**/*.{js,cjs,mjs,ts}`],
    languageOptions: {
      ecmaVersion: `latest`,
      globals: { ...globals.node, ...globals.browser },
    },
    plugins: { '@stylistic': stylistic, '@apify/apify-actor': apifyActor, '@typescript-eslint': tseslint.plugin },
    linterOptions: { reportUnusedDisableDirectives: `warn` },
    rules: {
      // Educational examples intentionally keep unused parameters and explicit void.
      'no-unused-vars': [`error`, { varsIgnorePattern: `Output`, argsIgnorePattern: `context|globalContext`, caughtErrors: `none` }],
      'no-void': `off`,
      'dot-notation': `off`,
      'prefer-const': `off`,
      '@stylistic/quotes': [`error`, `backtick`],
    },
  },
  {
    files: [`**/*.ts`],
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      // TypeScript owns name resolution; core no-undef misreads types and enums.
      'no-undef': `off`,
      'no-unused-vars': `off`,
      '@typescript-eslint/no-unused-vars': [`error`, {
        varsIgnorePattern: `Output`, argsIgnorePattern: `context|globalContext`, caughtErrors: `none`,
      }],
    },
  },
  {
    files: [`packages/bundler/index.js`, `packages/bundler/lib/**/*.js`, `packages/eslint-plugin-apify-actor/**/*.js`, `**/*.cjs`],
    languageOptions: { sourceType: `commonjs` },
  },
  {
    files: [`packages/eslint-config-apify-actor/**/*.js`],
    languageOptions: { sourceType: `module` },
  },
  {
    files: [`**/*.test.js`, `**/*.node-test.{js,cjs,mjs}`],
    languageOptions: { globals: globals.jest },
  },
]
