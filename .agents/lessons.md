# Lessons

Project-wide lessons learned across sessions. Rules that every agent must follow belong in `AGENTS.md`, not here.

- Actor tests mock the runtime clients (`dotenv`, `filenamify`, Elastic, `pg`), so a passing suite says nothing about upgrading them. Compare old and new versions in isolated installs, using the calls the actors actually make.
- `npm install <pkg>@<version>` re-sorts manifest keys, and `packages/eslint-config-apify-actor/.npmrc` saves `~` ranges. To keep dependency diffs minimal, edit the version in place and then run `npm install`.
