# Apify input UI playground

This actor prints its input so you can inspect what the input UI submits. Use
sample values only: do not enter credentials or sensitive data.

Run from the repository root:

```sh
npm --prefix actors-classic/actor-input-ui-playground ci
npm --prefix actors-classic/actor-input-ui-playground test
```

The offline tests verify that `INPUT_SCHEMA.json` still matches the generator
and that the actor reads and prints a local input fixture. After editing the
generator, update the schema with
`npm --prefix actors-classic/actor-input-ui-playground run generate`.

## Links

- Input Schema: https://raw.githubusercontent.com/apify/apify-shared-js/master/src/input_schema.json
