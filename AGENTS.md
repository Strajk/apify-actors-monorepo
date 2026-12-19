# AGENTS.md

Apify actors (scrapers and crawlers), primarily TypeScript entrypoints bundled into deployable Apify packages.

## Public repository

The repository is public on GitHub. Pushing a commit publishes its code, fixtures, commit message, and history, and deleting a file later does not remove earlier versions. Never commit credentials, tokens, personal data, or unredacted captures of authenticated pages; keep local secrets in the ignored `.env`. Write code comments, docs, and commit messages for outside readers. Before pushing, run `npm run check:public-release` (see [PUBLIC_RELEASE.md](PUBLIC_RELEASE.md)). It only catches known credential patterns, so review new fixtures yourself.

## Layout

- `actors/<name>.ts`: the actor sources. The leading JSDoc frontmatter (`@title`, `@description`, ...) and the `Input`/`Output` types generate the input schema and dataset view; the format is in [README.md](README.md#actor-sources). Shared helpers live in `actors/_utils/`.
- `actors-dist/<name>/`: output of the bundler (`packages/bundler`). Fix the source and rebuild rather than editing it, because the next build overwrites hand edits. Compiled entrypoints in `actors/` and collector JSON files are ignored; tests and shared helpers are tracked.
- `packages/`: the bundler, shared utilities, and the ESLint plugin and config.
- `actors-classic/`: standalone older projects with their own tooling. Leave them alone unless the task is about them.

## Conventions

- Use Apify SDK 3 and Crawlee 3 only (`Actor.main`, `Actor.getInput`, Crawlee crawlers). Don't add SDK 2 `Apify.*` calls or compatibility shims; the repo finished that migration.
- Give each actor offline regression coverage using saved HTML, local fixtures, or mocked API responses. Keep live requests out of CI.

## Commands

Run from the repo root on Node 24; first-time setup is in [CONTRIBUTING.md](CONTRIBUTING.md).

- Build one actor: `node packages/bundler/index.js --glob=actors/<name>.ts`
- After changing `actors/_utils/`: `npm run bundler:sync-utils` (add `-- --check` to detect stale copies without writing)
- Actor tests: `npm --prefix actors test`, or one actor with `cd actors && node --test <name>.node-test.js`
- Repo checks: `npm run test:review-fixes`, `npm test -- --runInBand`, `npm run test:lint-config`
- Lint: run `npx eslint <files>` on changed files, including untracked files. `npm run lint -- --max-warnings=0` checks tracked files, as in CI.

Lessons collected across sessions are in `.agents/lessons.md`.
