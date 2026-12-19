# Local packages

| Package | Purpose |
| --- | --- |
| [Bundler](bundler/) | Builds standalone Apify packages from the TypeScript actor sources. |
| [Shared](shared/) | Common Node.js helpers used by the bundler. |
| [ESLint plugin](eslint-plugin-apify-actor/) | Custom rules for Apify actors. |
| [ESLint preset](eslint-config-apify-actor/) | ESLint 10 flat config that enables actor rules and type-aware TypeScript checks. |

## Use the actor preset locally

From an ESM ESLint config at the repository root, import the preset by path:

```js
import actorPreset from './packages/eslint-config-apify-actor/index.js'

export default actorPreset
```

This is an example of using the preset, not a replacement for the
[repo's own config](../eslint.config.js). TypeScript files linted with the preset
must be included in a `tsconfig.json` that ESLint's project service can find.

See [Contributing](../CONTRIBUTING.md#run-offline-checks) for package setup and
checks. Run `npm run test:lint-config` to check both ESLint configs.
