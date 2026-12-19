# Crawlee request failure demo

An index request enqueues three synthetic product requests. One fails on purpose,
and the crawler saves the failure and continues processing the queue. No website
is fetched and no Apify token is required.

Install and start from the repository root:

```sh
npm --prefix actors-classic/demo-ultra-nightmare-mode install
npm --prefix actors-classic/demo-ultra-nightmare-mode test
npm --prefix actors-classic/demo-ultra-nightmare-mode start
```

The default dataset in `actors-classic/demo-ultra-nightmare-mode/storage/` contains
two `SUCCEEDED` records (IDs `1` and `2`) and one `FAILED` record (ID `fail`).
The actor exits successfully because the failed request is handled explicitly.
