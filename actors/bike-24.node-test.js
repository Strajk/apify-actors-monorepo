import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { load } from 'cheerio'
import assertDataset from './test-support/dataset.cjs'

function loadActor () {
  const handlers = {}
  const saved = []
  const source = readFileSync(new URL(`../actors-dist/bike-24/main.js`, import.meta.url), `utf8`)
  vm.runInNewContext(source.replace(/^import .*$/gm, ``), {
    Actor: { main () {} },
    createCheerioRouter: () => ({ addHandler: (name, fn) => { handlers[name] = fn } }),
    save: rows => saved.push(...rows),
  })
  const products = html => handlers.PRODUCTS({ $: load(html), request: { url: `https://example.com/?page=2` } })
  return { products, saved }
}

test(`Bike24 product rows with and without images match the generated schema`, async () => {
  const { products, saved } = loadActor()
  const tile = (id, image) => `<div class="product-tile">
    <a class="product-tile__anchor" href="/p${id}.html"></a>
    <div class="product-tile__title">Bike</div>
    <div class="product-tile__picture">${image}</div>
    <div class="productPrice" data-props='{"price":100}'></div>
  </div>`
  await products(tile(1, `<img src="/bike.jpg">`) + tile(2, ``))
  assert.deepEqual(saved.map(item => item.img), [`/bike.jpg`, undefined])
  assertDataset(`bike-24`, saved)
})

test(`Bike24 rejects incomplete tiles before saving the page`, async () => {
  const { products, saved } = loadActor()
  const link = `<a class="product-tile__anchor" href="/p1.html"></a>`
  const price = `<div class="productPrice" data-props='{"price":100}'></div>`
  for (const partial of [link, price]) {
    await assert.rejects(products(`<div class="product-tile">${partial}</div>`), /Missing Bike24 product URL or price data/)
  }
  assert.deepEqual(saved, [])
})
