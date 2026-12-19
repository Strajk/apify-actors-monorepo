import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { Actor } from 'apify'
import { BasicCrawler, CheerioCrawler, Configuration, log } from 'crawlee'
import { MemoryStorage } from '@crawlee/memory-storage'

// No production consumers: test the single modern runtime, not compatibility shims.
test(`Apify 3 exposes actor storage and lifecycle APIs`, () => {
  for (const key of [`main`, `getInput`, `pushData`, `openRequestQueue`, `openKeyValueStore`, `getValue`, `setValue`, `on`]) {
    assert.equal(typeof Actor[key], `function`, key)
  }
})

test(`Crawlee handles basic and HTML requests with modern callbacks`, async () => {
  const server = createServer((req, res) => {
    res.setHeader(`Content-Type`, `text/html`)
    res.end(`<h1>Modern runtime</h1>`)
  })
  await new Promise(resolve => server.listen(0, `127.0.0.1`, resolve))
  try {
    const url = `http://127.0.0.1:${server.address().port}`
    const config = new Configuration({ persistStorage: false })
    config.useStorageClient(new MemoryStorage({ persistStorage: false }))
    const quietLog = log.child({ prefix: `runtime-test` })
    quietLog.setLevel(log.LEVELS.ERROR)
    let basicCount = 0
    const basic = new BasicCrawler({
      log: quietLog,
      requestHandlerTimeoutSecs: 10,
      requestHandler: async () => { basicCount++ },
    }, config)
    await basic.run([{ url, uniqueKey: `basic` }])
    assert.equal(basicCount, 1)
    let title
    const cheerio = new CheerioCrawler({
      log: quietLog,
      requestHandler: async ({ $ }) => { title = $(`h1`).text() },
    }, config)
    await cheerio.run([{ url, uniqueKey: `cheerio` }])
    assert.equal(title, `Modern runtime`)
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
})
