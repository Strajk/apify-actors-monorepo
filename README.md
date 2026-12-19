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
`Input` and `Output` types to generate Apify schemas.
A sibling PNG is optional. For credentials, import the `SecretString` type from
[`actors/_utils/types.ts`](actors/_utils/types.ts) and use it in `Input` to mark
the field as secret in Apify. This doesn't protect plaintext local input files.
An inline union of string literals in `Input` becomes a dropdown without a
generated default.
If the crawler is created in a helper, set `@dockerfileTemplate: Playwright`
or `@dockerfileTemplate: Puppeteer` in the entrypoint when a browser image is needed.
An exact `playwright` version in `actors/package.json` selects the Firefox image
tag for that release when using the Playwright template.

Use JSDoc on an input or output property for its description. Append
`@label Listing URLs` to override the automatic label. In the actor header,
`@readme: |` preserves Markdown line breaks while `@readme: >` adds a hard
break after each line.

```ts
/**
 * @title: URL echo
 * @description: Saves the supplied URL to the dataset.
 * */
import { Actor } from "apify"

type Input = { url: string }
type Output = {
  /** URL submitted by the caller. */
  url: string, // e.g. https://example.com
}

void Actor.main(async () => {
  const { url } = (await Actor.getInput<Input>()) ?? {}
  if (!url) throw new Error("Provide an input URL")
  const row: Output = { url }
  await Actor.pushData(row)
})
```

For a real crawler, see [Canyon](actors/canyon-com.ts) and its
[shared crawler helper](actors/_utils/canyon.js).

### Dataset output

Declare `type Output` for **one row** of the default dataset, even when pushing
batches. The bundler generates a [results link](https://docs.apify.com/actors/development/actor-definition/output-schema),
the [dataset fields](https://docs.apify.com/storage/dataset-schema) used by Apify MCP,
the Console overview and the README field list. A field's JSDoc supplies its
description. A trailing `// e.g.` supplies a typed example.

Apify [validates writes](https://docs.apify.com/storage/dataset-schema/validation)
and can reject a whole batch for one invalid row. Use `price: number | null`
when the key is always present and `price?: number` when it can be absent.
The bundler supports primitives, string choices, arrays, nested objects and
local type aliases. Unsupported types fail the build with the field path.

For pass-through records, declare known fields and add `[key: string]: unknown`
as in [99 Spokes](actors/99spokes.ts). This keeps the default view unfiltered.
Omit `Output` for an actor without results to emit an empty output schema.

To keep the Console table short, list columns in the actor header with
`@overview: listing, price, priceCurrency, pubDate, link`. The order controls
the table, and **All fields** keeps the complete row. Use a field comment
such as `/** Time of publication. @label Published @format date */` to set the
display format without changing the JSON type. See
[Cyklobazar](actors/cyklobazar-cz.ts) for a complete example.

For a file saved with `Actor.setValue('feed.xml', ...)` in the default key-value
store, add `@outputFile.feed: feed.xml RSS feed` to the header. The run's
`output.feed` then links to that record alongside the dataset.

## License

[MIT](LICENSE). Code copied from other projects keeps its original license; see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
