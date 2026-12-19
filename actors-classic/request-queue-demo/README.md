# Request queue persistence demo

Adds the same request twice and writes a `QUEUE_RESULT` record. The example
uses the URL as a queue key; it does not fetch a page or require a token.

Run from the repository root:

```sh
npm --prefix actors-classic/request-queue-demo install
npm --prefix actors-classic/request-queue-demo test
npm --prefix actors-classic/request-queue-demo start
```

By default, the named `PERSISTENT` queue uses local storage. With fresh storage,
the first enqueue is new and the second is a duplicate. Run again with the same
storage and both are duplicates. To try `MEMORY`, put `{"mode":"MEMORY"}` in
`storage/key_value_stores/default/INPUT.json` under the demo directory: the
second enqueue is still a duplicate, but the queue resets on each run.

Read the result in `storage/key_value_stores/default/QUEUE_RESULT.json` under
the demo directory. The offline tests exercise both modes in fresh temporary
storage directories.
