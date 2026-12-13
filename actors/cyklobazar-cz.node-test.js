import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(new URL(`../packages/bundler/index.js`, import.meta.url));
const { transformSync } = require(`@swc/core`);
const priceSandbox = { Actor: { main() {} } };
const actorSource = transformSync(readFileSync(new URL(`./cyklobazar-cz.ts`, import.meta.url), `utf8`)
  .replace(/^import .*;?\n/gm, ``), { jsc: { parser: { syntax: `typescript` }, target: `es2022` } }).code;
vm.runInNewContext(actorSource, priceSandbox);
// Normalize VM objects into this realm for strict structural assertions.
const priceFields = raw => ({ ...priceSandbox.priceFields(raw) });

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

test(`dataset overview exposes structured fields`, () => {
  const config = JSON.parse(readFileSync(new URL(`../actors-dist/cyklobazar-cz/.actor/actor.json`, import.meta.url)));
  const view = config.storages.dataset.views.overview;
  for (const field of [`price`, `priceCurrency`, `priceRaw`]) {
    assert.ok(view.transformation.fields.includes(field));
    assert.ok(view.display.columns.some(column => column.field === field));
  }
  assert.equal(view.display.columns.find(c => c.field === `price`).format, `number`);
});

test(`real handler saves numeric price without changing existing RSS fields`, async () => {
  let main, crawlerOptions;
  const records = [];
  const queue = { addRequest: async () => {} };
  const Actor = {
    main: fn => { main = fn; }, getInput: async () => ({ urls: [{ url: `https://www.cyklobazar.cz/vsechny-kategorie` }] }),
    openRequestQueue: async () => queue,
    pushData: record => { records.push(...(Array.isArray(record) ? record : [record])); return Promise.resolve(); },
    CheerioCrawler: class { constructor(options) { crawlerOptions = options; } async run() {} },
  };
  const entry = process.env.TEST_CYKLOBAZAR_DIST ? `../actors-dist/cyklobazar-cz/main.js` : `./cyklobazar-cz.ts`;
  const source = transformSync(readFileSync(new URL(entry, import.meta.url), `utf8`).replace(/^import .*;?\n/gm, ``), { jsc: { parser: { syntax: `typescript` }, target: `es2022` } }).code;
  vm.runInNewContext(source, { Actor, CheerioCrawler: Actor.CheerioCrawler, console, URL });
  await main();
  for (const raw of [`42\u00a0000 Kč`, `neuvedeno`]) {
    const el = {};
    const values = { h4: `Test bike`, '.cb-offer__desc': `Description`, '.cb-offer__price': raw,
      '.cb-offer__tag-location, .cb-offer__vertical-location': `Brno`, '.cb-offer__tag-brand': `Canyon`, '.cb-offer__tag-user': `Seller` };
    const $ = selector => {
      if (selector === el) return { hasClass: () => false, attr: () => `/inzerat/123/test`,
        find: selector => ({ text: () => values[selector] ?? ``, attr: () => `Vytvořeno 31. 5. 2022, 14:36` }) };
      if (selector === `[class=paginator__item]`) return { last: () => ({ find: () => ({ text: () => `1` }) }) };
      return { each: fn => fn(0, el) };
    };
    await crawlerOptions.requestHandler({ request: { url: `https://www.cyklobazar.cz/vsechny-kategorie` }, $ });
    const record = records.at(-1);
    assert.equal(record.title, `Test bike [${raw.replace(/\s/g, ``)}]`);
    assert.equal(record.description, `Description [@Brno #Canyon ~Seller]`);
    assert.equal(record.link, `https://www.cyklobazar.cz/inzerat/123/test`);
    assert.equal(record.guid, `123`);
    assert.ok(Number.isFinite(Date.parse(record.pubDate)));
    assert.equal(record.price, raw === `neuvedeno` ? null : 42000);
    assert.equal(record.priceRaw, raw);
    assert.equal(typeof JSON.parse(JSON.stringify(records[0])).price, `number`);
  }
});

async function handlerHarness(input, pushData = async () => {}) {
  let main, options;
  const queued = [];
  const Actor = {
    main: fn => { main = fn; }, getInput: async () => input,
    openRequestQueue: async () => ({ addRequest: async request => queued.push(request) }),
    pushData,
  };
  const source = transformSync(readFileSync(new URL(`./cyklobazar-cz.ts`, import.meta.url), `utf8`)
    .replace(/^import .*;?\n/gm, ``), { jsc: { parser: { syntax: `typescript` }, target: `es2022` } }).code;
  const sandbox = { Actor, CheerioCrawler: class { constructor(value) { options = value; } async run() {} }, console, URL };
  vm.runInNewContext(source, sandbox);
  await main();
  return { handler: options.requestHandler, queued, date: sandbox.dateFromString };
}

test(`rejects empty, malformed, foreign and paginated inputs`, async () => {
  for (const urls of [[], null, {}, [{ url: `bad` }], [{}],
    [{ url: `https://www.cyklobazar.cz.evil.test/` }],
    [{ url: `https://www.cyklobazar.cz@evil.test/` }],
    [{ url: `https://www.cyklobazar.cz/?vp-page=2` }]]) {
    await assert.rejects(handlerHarness({ urls }));
  }
});

test(`Czech dates are timezone independent and malformed dates are rejected`, async () => {
  const { date } = await handlerHarness({ urls: [{ url: `https://www.cyklobazar.cz/` }] });
  assert.equal(date(`31. 5. 2022, 14:36`).toISOString(), `2022-05-31T12:36:00.000Z`);
  assert.equal(date(`13. 11. 2026, 14:36`).toISOString(), `2026-11-13T13:36:00.000Z`);
  for (const raw of [undefined, ``, `yesterday`, `31. 2. 2026, 12:00`, `1. 13. 2026, 00:00`, `1. 1. 2026, 24:00`]) {
    assert.equal(date(raw), null);
  }
});

test(`HTML handler preserves filters, skips pinned cards and awaits dataset persistence`, async () => {
  const { load } = await import(`cheerio`);
  let resolveWrite;
  const writes = [];
  const { handler, queued } = await handlerHarness({ urls: [{ url: `https://www.cyklobazar.cz/vsechny-kategorie?q=canyon` }] },
    records => { writes.push(...records); return new Promise(resolve => { resolveWrite = resolve; }); });
  const $ = load(`<ul><li class="paginator__item"><a class="cb-btn">3</a></li></ul>
    <main class="layout__main"><div class="cb-offer-list">
    <a class="cb-offer cb-offer--is-pinned" href="/inzerat/pinned/test"><h4>Pinned</h4></a>
    <a class="cb-offer" href="/inzerat/abc123/bike"><h4>Bike</h4><span class="cb-time-ago" title="Vytvořeno 13. 11. 2026, 14:36"></span><strong class="cb-offer__price">19 000 Kč</strong></a>
    <a class="cb-offer" href="/inzerat/profile123/bike"><h4>Profile bike</h4><div class="cb-offer__photo"><img src="/uploads/items/2026/11/8/123/image.jpg"></div></a>
    <a class="cb-offer"><h4>Advertisement</h4></a>
    </div></main>`);
  let finished = false;
  const pending = handler({ request: { url: queued[0].url }, $ }).then(() => { finished = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false);
  assert.equal(writes.length, 2);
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
  assert.deepEqual(schema.properties.urls.prefill, [{ url: `https://www.cyklobazar.cz/u/moMPoDQ53Gmv0/jiri-vitek` }]);
  const input = Object.fromEntries(Object.entries(schema.properties)
    .filter(([, field]) => Object.hasOwn(field, `prefill`))
    .map(([key, field]) => [key, field.prefill]));
  for (const key of schema.required) assert.ok(Object.hasOwn(input, key), `Missing prefilled required field: ${key}`);
  const { queued } = await handlerHarness(input);
  assert.deepEqual(queued.map(request => request.url), input.urls.map(request => request.url));
});
