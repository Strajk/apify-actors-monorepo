# Apify actors monorepo

Scrapers and examples built with Apify 3 and Crawlee, plus a bundler that turns
TypeScript actor sources into standalone Apify packages.

- [`actors/`](actors/) contains TypeScript actor entrypoints and shared helpers.
- [`actors-dist/`](actors-dist/) contains generated packages for selected actors.
  Change the sources rather than editing these files by hand.
- [`actors-classic/`](actors-classic/) contains standalone projects, including the
  [Bikero Python scraper](actors-classic/bikero-cz-py/) and the
  [offline Crawlee failure demo](actors-classic/demo-ultra-nightmare-mode/).
- [`packages/`](packages/README.md) contains the bundler, shared helpers, and
  ESLint tooling. The bundler generates JavaScript, dependency manifests,
  Dockerfiles and Apify schemas.

See [Contributing](CONTRIBUTING.md) to set up the repo and run offline checks,
or [Public release](PUBLIC_RELEASE.md) before publishing the repository.

## Actor sources

The bundler reads metadata from a leading JSDoc comment and uses the TypeScript
`Input` and `Output` types to generate the input schema and dataset view.
A sibling PNG is optional. For credentials, import the `SecretString` type from
[`actors/_utils/types.ts`](actors/_utils/types.ts) and use it in `Input` to mark
the field as secret in Apify. This doesn't protect plaintext local input files.
An inline union of string literals in `Input` becomes a dropdown without a
generated default.
If the crawler is created in a helper, set `@dockerfileTemplate: Playwright`
or `@dockerfileTemplate: Puppeteer` in the entrypoint when a browser image is needed.
An exact `playwright` version in `actors/package.json` selects the Firefox image
tag for that release when using the Playwright template.

```ts
/**
 * @title: URL echo
 * @description: Saves the supplied URL to the dataset.
 * */
import { Actor } from "apify"

type Input = { url: string }
type Output = { url: string }

void Actor.main(async () => {
  const { url } = (await Actor.getInput<Input>()) ?? {}
  if (!url) throw new Error("Provide an input URL")
  await Actor.pushData({ url })
})
```

For a real crawler, see [Canyon](actors/canyon-com.ts) and its
[shared crawler helper](actors/_utils/canyon.js).

## License

[MIT](LICENSE). Code copied from other projects keeps its original license; see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
