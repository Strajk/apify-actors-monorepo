import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from 'cheerio';
import assertDataset from './test-support/dataset.cjs';

const require = createRequire(new URL(`../packages/bundler/index.js`, import.meta.url));
const { transformSync } = require(`@swc/core`);
const helpers = { Actor: { main() {} } };
const entry = process.env.TEST_CYKLOBAZAR_DIST ? `../actors-dist/cyklobazar-cz/main.js` : `./cyklobazar-cz.ts`;
const actorSource = transformSync(readFileSync(new URL(entry, import.meta.url), `utf8`)
  .replace(/^import .*;?\n/gm, ``), { jsc: { parser: { syntax: `typescript` }, target: `es2022` } }).code;
vm.runInNewContext(actorSource, helpers);
// Normalize VM objects into this realm for strict structural assertions.
const priceFields = raw => ({ ...helpers.priceFields(raw) });

for (const [raw, amount, currency = `CZK`] of [
  [`500 Kč`, 500], [`42 000 Kč`, 42000], [`6 900 Kč`, 6900],
  [`20 500 Kč`, 20500], [`65 000 Kč`, 65000],
  [`42\u00a0000\u00a0Kč`, 42000], [`42\u202f000 Kč`, 42000],
  [`0 Kč`, 0], [`1 234,50 Kč`, 1234.5], [`1234.50 CZK`, 1234.5],
  [`3999€`, 3999, `EUR`], [`1 234,50 EUR`, 1234.5, `EUR`],
]) {
  test(`numeric price: ${raw}`, () => {
    assert.deepEqual(priceFields(raw), { price: amount, priceCurrency: currency, priceRaw: raw });
  });
}
for (const raw of [``, undefined, null, `neuvedeno`, `dohodou`, `zdarma`,
  `od 500 Kč`, `500–1000 Kč`, `500 Kč / 20 EUR`, `-500 Kč`,
  `42 00 Kč`, `1.234.56 Kč`, `500`, `9007199254740992 Kč`]) {
  test(`unknown or ambiguous price: ${raw}`, () => {
    assert.deepEqual(priceFields(raw), { price: null, priceCurrency: null, priceRaw: raw ?? `` });
  });
}

test(`overview links the offer and leaves original RSS fields in All fields`, () => {
  const config = JSON.parse(readFileSync(new URL(`../actors-dist/cyklobazar-cz/.actor/actor.json`, import.meta.url)));
  const view = config.storages.dataset.views.overview;
  assert.deepEqual(view.display.properties, {
    listing: { label: `Listing`, format: `text` },
    price: { label: `Price`, format: `number` },
    priceCurrency: { label: `Currency`, format: `text` },
    pubDate: { label: `Published`, format: `date` },
    link: { label: `Listing URL`, format: `link` },
  });
  assert.deepEqual(view.transformation.fields, [`listing`, `price`, `priceCurrency`, `pubDate`, `link`]);
  const fields = config.storages.dataset.fields.properties;
  assert.deepEqual([fields.price.example, fields.priceCurrency.example, fields.priceRaw.example], [3999, `EUR`, `3 999 €`]);
  assert.equal(fields.guid.title, `Listing ID`);
  assert.ok(Object.values(fields).every(field => field.example !== undefined && !field.description.includes(`@label`)));
});

const search = `https://www.cyklobazar.cz/vsechny-kategorie?q=canyon`;
const card = (id, day = 1) => `<a class="cb-offer" href="/inzerat/${id}/bike?a=1&amp;b=2">
  <h4>Bike &amp; &lt;fast&gt;</h4><span class="cb-time-ago" title="Vytvořeno ${day}. 11. 2026, 14:36"></span>
  <span class="cb-offer__desc">&lt;img src=x&gt; &amp; text</span><strong class="cb-offer__price">42 000 Kč</strong></a>`;
const list = html => `<main class="layout__main"><div class="cb-offer-list">${html}</div></main>`;

test(`real handler saves numeric price without changing existing RSS fields`, async () => {
  for (const raw of [`42\u00a0000 Kč`, `neuvedeno`]) {
    const { records } = await runActor({ pages: [list(`
      <a class="cb-offer" href="/inzerat/123/test"><h4>Test bike</h4>
        <span class="cb-time-ago" title="Vytvořeno 31. 5. 2022, 14:36"></span>
        <span class="cb-offer__price">${raw}</span><span class="cb-offer__desc">Description</span>
        <span class="cb-offer__tag-location">Brno</span><span class="cb-offer__tag-brand">Canyon</span>
        <span class="cb-offer__tag-user">Seller</span></a>`)] });
    const [record] = records;
    assertDataset(`cyklobazar-cz`, records);
    assert.equal(record.listing, `Test bike`);
    assert.equal(record.title, `Test bike [${raw.replace(/\s/g, ``)}]`);
    assert.equal(record.description, `Description [@Brno #Canyon ~Seller]`);
    assert.equal(record.link, `https://www.cyklobazar.cz/inzerat/123/test`);
    assert.equal(record.guid, `123`);
    assert.ok(Number.isFinite(Date.parse(record.pubDate)));
    assert.equal(record.priceRaw, raw);
    assert.equal(JSON.parse(JSON.stringify(record)).price, raw === `neuvedeno` ? null : 42000);
  }
});

async function runActor({ input = {}, pages = [], records = [], requestsFailed = 0, pushData } = {}) {
  let main, options;
  const queued = [];
  const files = new Map();
  const Actor = {
    main: fn => { main = fn; }, getInput: async () => input,
    openRequestQueue: async () => ({ addRequest: async request => queued.push(request) }),
    openDataset: async () => ({ forEach: async fn => { for (const record of records) await fn(record); } }),
    setValue: async (key, value, { contentType }) => files.set(key, { text: value.toString(), contentType }),
    pushData: pushData ?? (async rows => { records.push(...rows); }),
  };
  class CheerioCrawler {
    constructor(value) { options = value; }
    async run() {
      await Promise.all(pages.map((html, i) => options.requestHandler({ request: queued[i], $: load(html) })));
      return { requestsFailed };
    }
  }
  vm.runInNewContext(actorSource, { Actor, CheerioCrawler, URL });
  await main();
  return { handler: options.requestHandler, queued, records, files };
}

test(`rejects empty, malformed, foreign and paginated inputs`, async () => {
  for (const urls of [[], null, {}, [{ url: `bad` }], [{}],
    [{ url: `https://www.cyklobazar.cz.evil.test/` }],
    [{ url: `https://www.cyklobazar.cz@evil.test/` }],
    [{ url: `https://www.cyklobazar.cz/?vp-page=2` }]]) {
    await assert.rejects(runActor({ input: { urls } }));
  }
});

test(`Czech dates are timezone independent and malformed dates are rejected`, () => {
  const date = helpers.dateFromString;
  assert.equal(date(`31. 5. 2022, 14:36`).toISOString(), `2022-05-31T12:36:00.000Z`);
  assert.equal(date(`13. 11. 2026, 14:36`).toISOString(), `2026-11-13T13:36:00.000Z`);
  for (const raw of [undefined, ``, `yesterday`, `31. 2. 2026, 12:00`, `1. 13. 2026, 00:00`, `1. 1. 2026, 24:00`]) {
    assert.equal(date(raw), null);
  }
});

test(`HTML handler preserves filters, skips pinned cards and awaits dataset persistence`, async () => {
  let resolveWrite;
  const writes = [];
  const { handler, queued } = await runActor({
    input: { urls: [{ url: search }] },
    pushData(records) {
      writes.push(...records);
      return new Promise(resolve => { resolveWrite = resolve; });
    },
  });
  const $ = load(`<ul><li class="paginator__item"><a class="cb-btn">3</a></li></ul>
    <main class="layout__main"><div class="cb-offer-list">
    <a class="cb-offer cb-offer--is-pinned" href="/inzerat/pinned/test"><h4>Pinned</h4></a>
    <a class="cb-offer" href="/inzerat/abc123/bike"><h4>Bike</h4><span class="cb-time-ago" title="Vytvořeno 13. 11. 2026, 14:36"></span><strong class="cb-offer__price">19 000 Kč</strong>
      <span class="cb-offer__desc">Lightly used</span><span class="cb-offer__tag-location">Brno</span><span class="cb-offer__tag-user">Seller</span></a>
    <a class="cb-offer" href="/inzerat/profile123/bike"><h4>Profile bike</h4><div class="cb-offer__photo"><img src="/uploads/items/2026/11/8/123/image.jpg"></div></a>
    <a class="cb-offer"><h4>Advertisement</h4></a>
    </div></main>`);
  let finished = false;
  const pending = handler({ request: { url: queued[0].url }, $ }).then(() => { finished = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false);
  assert.equal(writes.length, 2);
  assert.equal(writes[0].description, `Lightly used [@Brno ~Seller]`);
  assert.equal(writes[1].description, ``);
  assert.equal(writes[1].title, `Profile bike`);
  assert.equal(writes[0].pubDate, `2026-11-13T13:36:00.000Z`);
  assert.equal(writes[1].pubDate, `2026-11-07T23:00:00.000Z`);
  assert.deepEqual(queued.slice(1).map(r => new URL(r.url).searchParams.get(`q`)), [`canyon`, `canyon`]);
  assert.deepEqual(queued.slice(1).map(r => new URL(r.url).searchParams.get(`vp-page`)), [`2`, `3`]);
  resolveWrite();
  await pending;
  assert.equal(finished, true);
});

// QA starts the actor with schema-prefilled input rather than the runtime fallback.
test(`generated QA input uses URL objects and is accepted by the actor`, async () => {
  const schema = JSON.parse(readFileSync(new URL(`../actors-dist/cyklobazar-cz/INPUT_SCHEMA.json`, import.meta.url)));
  assert.equal(schema.properties.urls.editor, `requestListSources`);
  assert.equal(schema.properties.urls.title, `Listing URLs`);
  assert.match(schema.properties.urls.description, /filters.*all pages/);
  assert.deepEqual(schema.properties.urls.prefill, [{ url: `https://www.cyklobazar.cz/vsechny-kategorie?q=canyon%20strive` }]);
  assert.deepEqual((await runActor()).queued.map(r => r.url), schema.properties.urls.prefill.map(r => r.url));
  const input = Object.fromEntries(Object.entries(schema.properties)
    .filter(([, field]) => Object.hasOwn(field, `prefill`))
    .map(([key, field]) => [key, field.prefill]));
  for (const key of schema.required) assert.ok(Object.hasOwn(input, key), `Missing prefilled required field: ${key}`);
  const { queued } = await runActor({ input });
  assert.deepEqual(queued.map(request => request.url), input.urls.map(request => request.url));
});

test(`overlapping searches produce one row per ID and two safe, newest-first previews`, async () => {
  const { records, files } = await runActor({
    input: { urls: [{ url: search }, { url: search + `+bike` }] },
    pages: [list(card(1) + card(1) + card(2, 2)), list(card(2, 2))],
  });
  assert.deepEqual(records.map(row => row.guid), [`1`, `2`]);
  assertDataset(`cyklobazar-cz`, records);
  const rss = files.get(`feed.xml`);
  assert.match(rss.contentType, /^application\/rss\+xml/);
  const xml = load(rss.text, { xml: true });
  assert.equal(xml(`rss`).attr(`version`), `2.0`);
  assert.deepEqual(xml(`item guid`).toArray().map(el => xml(el).text()), [`2`, `1`]);
  assert.equal(xml(`item guid`).first().attr(`isPermaLink`), `false`);
  assert.equal(xml(`item pubDate`).first().text(), `Mon, 02 Nov 2026 13:36:00 GMT`);
  assert.equal(xml(`item title`).first().text(), records[1].title);
  assert.equal(xml(`item link`).first().text(), records[1].link);
  assert.equal(load(xml(`item description`).first().text())(`body`).text(), records[1].description);
  const report = files.get(`latest.html`);
  assert.match(report.contentType, /^text\/html/);
  const $ = load(report.text);
  assert.deepEqual($(`main a`).toArray().map(a => $(a).attr(`href`)), [records[1].link, records[0].link]);
  assert.equal($(`main a`).first().text(), records[1].listing);
  assert.equal($(`img, fast, script`).length, 0);
  assert.equal($(`time`).first().attr(`datetime`), records[1].pubDate);
});

test(`after a restart both previews keep the newest 100 across pages and the dataset keeps every offer`, async () => {
  const first = await runActor({ pages: [list(card(1) + card(2, 3))] });
  const more = Array.from({ length: 99 }, (_, i) => card(i + 3, 2)).join(``);
  const { records, files } = await runActor({ pages: [list(card(2, 3) + more)], records: first.records });
  assert.equal(records.length, 101);
  assert.equal(new Set(records.map(row => row.guid)).size, 101);
  const xml = load(files.get(`feed.xml`).text, { xml: true });
  const $ = load(files.get(`latest.html`).text);
  const links = xml(`item link`).toArray().map(el => xml(el).text());
  assert.equal(links.length, 100);
  assert.equal(links[0], records[1].link);
  assert.ok(!links.includes(records[0].link));
  assert.deepEqual($(`main a`).toArray().map(a => $(a).attr(`href`)), links);
});

test(`a real zero is publishable, an unknown page or exhausted retry fails the run`, async () => {
  const { files, handler } = await runActor({ pages: [
    `<main class="layout__main"><div class="condition-filter__section"> Nalezeno inzerátů: 0 </div></main>`,
  ] });
  assert.doesNotMatch(files.get(`feed.xml`).text, /<item>/);
  assert.match(files.get(`latest.html`).text, /No listings/);
  await assert.rejects(handler({ request: { url: search }, $: load(`<main>Try again</main>`) }), /recognize/);
  await assert.rejects(runActor({ pages: [list(card(1))], requestsFailed: 1 }), /failed/);
});

test(`retries can save the same ID after a failed write`, async () => {
  let attempts = 0;
  const { handler } = await runActor({
    async pushData() {
      if (++attempts === 1) throw new Error(`disk full`);
    },
  });
  const context = { request: { url: search }, $: load(list(card(1))) };
  await assert.rejects(handler(context), /disk full/);
  await handler(context);
  assert.equal(attempts, 2);
});
