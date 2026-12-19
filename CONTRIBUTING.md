## Contributing new shop scraper

Beware: Not super polished, just writing down how it is.

## Development setup

Use Node.js 24 and Python 3.11 (with `uv` for the offline Python tests).
Run these commands from the repository root; the bundler has its own dependencies.

```sh
npm install --legacy-peer-deps
npm --prefix actors install --legacy-peer-deps
npm --prefix packages/bundler install --legacy-peer-deps
npm --prefix actors run test:runtime
npm run test:review-fixes
npm --prefix actors run test:canyon
uv run --python 3.11 --with 'scrapy>=2.19,<3' --with 'price-parser>=0.3.4,<0.4' \
  python -m unittest discover -s actors-classic/bikero-cz-py -p 'test_*.py' -v
```

Build an actor with `node packages/bundler/index.js --glob=actors/canyon-com.ts`.
After changing shared utilities, run `npm run bundler:sync-utils` to regenerate
utility copies in retained distributions. Do not hand-edit generated code.

Actor lint configuration uses the versioned root configuration. Experimental
local ESLint packages are not required for a public checkout.

See [PUBLIC_RELEASE.md](PUBLIC_RELEASE.md) before sharing the repository.

#### Verify that the dev stack works on an existing scraper (Canyon):

- `npm i --legacy-peer-deps`
- `cd actors && npm i --legacy-peer-deps`
- open the `actors/canyon-com.ts` file in VSCode (important because predefined launch config uses `${relativeFile}`)
- Run > Start Debugging (or `F5`)
- Terminal should open, scraper should start running, logs should start appearing, you should see sth like:
  - `Starting the crawl`
  - ...
  - `handleCategory https://www.bike-discount.de/en/adidas`
  - ...
  - `Crawl finished`
  - `Terminal status message: Finished! Total 917 requests: 917 succeeded, 0 failed.` (numbers may vary)
- Inspect the actor's dataset in its configured local storage directory
- Pick few random files and check that the data looks good
- Don't forget you can also use debugger!
- It should look like this https://share.cleanshot.com/RCYdjTCQ

#### Create a new scraper

- Create a new file in `actors` folder, e.g. `actors/decathlon-cz.ts`
- Do your best, take inspiration from existing scrapers
- Submit PR
- When running on the platform, it will automatically save the results to database instead of the file system. No need to worry about that :)

## Linting

Use Node.js 20.19+, 22.13+, or 24+ and run `npm install`, then `npm run lint`.
ESLint 10 uses `eslint.config.js`; `.eslintrc.cjs` is no longer used. The flat config
keeps the project's backtick preference and educational unused-parameter exceptions,
with separate TypeScript, CommonJS, and test settings. Generated actor distributions
and runtime storage are excluded.

The local rule plugin and shareable actor preset also target ESLint 10. Install their
dependencies with `npm install --prefix packages/eslint-plugin-apify-actor` and
`npm install --prefix packages/eslint-config-apify-actor`. The shareable preset exports
a flat-config array; its TypeScript promise rules require a project tsconfig.
