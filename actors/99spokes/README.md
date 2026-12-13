# 99 Spokes export

Uses the [official API](https://api.99spokes.com/openapi/static/index.html), with Apify 3 and Crawlee. Requires a token issued to you by 99 Spokes; access and returned fields depend on that token's permissions.

```json
{"token":"YOUR_API_TOKEN","makers":["canyon"],"mode":"LIVE","debug":false}
```

`makers` defaults to `["canyon"]`. Maker IDs are accepted dynamically rather than frozen to an old list. `mode` defaults to `TEST` for compatibility: it fetches the three original 2022 Canyon examples by exact ID. A missing example fails the run. Set `LIVE` to export all accessible bikes for each maker.

LIVE mode starts with `cursor=start` and follows `nextCursor`, requesting 30 bikes per page and all permitted fields (`include=*`). Each completed page is saved to the Apify dataset before its successor is queued. Requests use distinct queue keys, including the exact cursor, so a resumed run can continue pending pages. Start a fresh dataset/queue for a fresh export. A crash between saving a page and marking its request complete can produce duplicates on resume; consumers should deduplicate by bike ID.

There is no local MongoDB requirement or built-in credential. HTTP, authentication, malformed response, and pagination errors fail the run instead of silently reporting success. Requests time out after 30 seconds and run serially without automatic retries; transient failures require resuming the run. API limits and permissions still apply, and pages may be smaller than requested.

Run focused regression tests from the repository root:

```sh
node --test actors/99spokes.node-test.js
```

The historical `web.json` is a captured website GraphQL response, not the current export format or an API dependency.
