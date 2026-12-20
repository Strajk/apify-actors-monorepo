# Contributing

Use the Node.js version in [`.node-version`](.node-version) (also used by CI).
If you use `fnm`, select it with `fnm use`. Then run these commands from the
repository root:

```sh
npm ci
npm --prefix actors ci
npm --prefix packages/shared ci
npm --prefix packages/bundler ci
```

## Build and test an actor

Run the Canyon regression tests and build its standalone package:

```sh
npm --prefix actors run test:canyon
node packages/bundler/index.js --glob=actors/canyon-com.ts
```

The tests use saved HTML and local fixtures rather than crawling Canyon.
The build writes to `actors-dist/canyon-com/` and refreshes the local collector
file. To add an actor, follow the [source format](README.md#actor-sources),
add an offline regression test, and review the generated files before staging.
Declare runtime packages in `actors/package.json` with versions or version ranges;
the bundler rejects missing declarations, `*`, and `latest`.
To rebuild all actors, run `npm run bundler:build`. It reads the actor list from
the Git index and builds their working-tree contents, so untracked drafts are
only built when requested explicitly with the single-actor command above.
With the [Apify CLI](https://docs.apify.com/cli) installed, run
`npm run bundler:validate-schemas` to validate input, output and dataset schemas
locally. This command does not log in or deploy actors. Use
[`assertDataset`](actors/test-support/dataset.cjs) in offline tests to check
serialized rows against the generated schema.

To debug a TypeScript entrypoint, open it in VS Code and select
**Run current scraper (TS)**. Use Node.js 24: the launch config uses Node's
TypeScript transform for constructs such as enums, without a separate loader.
For a fresh local Crawlee run, point `CRAWLEE_STORAGE_DIR` at a new directory
instead of deleting existing queues and datasets.

After changing a shared utility, use `npm run bundler:sync-utils` to refresh
tracked copies without rebuilding whole packages. Use
`npm run bundler:sync-utils -- --check` to detect stale or missing copies without
rewriting them. Do not edit generated code directly.

## Run offline checks

Run all actor and runtime Node tests with one command, then run the
repository checks and Jest tests for Alza and the shared price parser:

```sh
npm run typecheck
npm --prefix actors test
npm run test:review-fixes
```

Run `npm run typecheck` from the root to use the TypeScript 7 compiler installed
in `actors/`. The [actor project](actors/tsconfig.json) checks top-level actor
entrypoints (including local drafts) and TypeScript helpers under `_utils/` in
strict mode. It infers types from imported JavaScript helpers and skips checking
JavaScript bodies and dependency declarations. SWC handles the build, so
typechecking writes no files. The root and ESLint preset keep TypeScript 6
for the compiler API required by `typescript-eslint` 8.

For package tests and ESLint, also install the local packages:

```sh
npm --prefix packages/eslint-plugin-apify-actor ci
npm --prefix packages/eslint-config-apify-actor ci
npm test -- --runInBand
npm run test:lint-config
npm run lint
```

ESLint 10 uses the root `eslint.config.js`. The shareable preset uses
type-aware TypeScript rules and expects a project tsconfig. `npm run lint` checks
tracked files from the working tree. To check a new file before staging it, run
`npx eslint <file>`.

For Python tests, follow the [Bikero scraper instructions](actors-classic/bikero-cz-py/README.md).
The [offline checks workflow](.github/workflows/checks.yml) runs the Node checks
and Bikero's Python tests on pushes to `master` and pull requests. It rebuilds the
generated actor packages and fails if any files under `actors-dist/` change or appear.
The Python job installs dependencies from Bikero's Poetry lockfile.
Before making the repository public, read [PUBLIC_RELEASE.md](PUBLIC_RELEASE.md).
