import assertDataset from './test-support/dataset.cjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialRequests, processRequest, validateInput } from './_utils/99spokes.js'

const input = extra => validateInput({ token: `test-token`, ...extra })
const response = data => Response.json(data)

test(`validates credentials and input, accepts new makers, preserves safe TEST default`, () => {
  assert.throws(() => validateInput(), /token/)
  for (const extra of [{ token: `` }, { makers: [] }, { makers: [`bad/id`] }, { mode: `other` }, { debug: `true` }]) {
    assert.throws(() => input(extra))
  }
  assert.equal(input().mode, `TEST`)
  assert.deepEqual(input({ makers: [`newmaker`, `newmaker`] }).makers, [`newmaker`])
})

test(`TEST queues all three distinct exact IDs without fuzzy search`, async () => {
  const requests = initialRequests(input()), saved = []
  assert.equal(new Set(requests.map(r => r.uniqueKey)).size, 3)
  for (const request of requests) await processRequest(request.url, {
    token: `secret`, pushData: async item => saved.push(item),
    fetch: async (url, options) => {
      assert.equal(url.searchParams.get(`q`), null)
      assert.equal(options.headers.Authorization, `Bearer secret`)
      return response({ id: url.pathname.split(`/`).at(-1), components: { frame: `carbon` } })
    },
  })
  assert.equal(saved.length, 3)
  assertDataset(`99spokes`, saved)
  assert.deepEqual(saved[0].components, { frame: `carbon` })
})

test(`LIVE follows opaque cursors through short and empty pages and preserves raw fields`, async () => {
  const queue = initialRequests(input({ mode: `LIVE`, makers: [`canyon`, `trek`] }))
  const saved = [], cursors = []
  for (let i = 0; i < queue.length; i++) await processRequest(queue[i].url, {
    token: `secret`,
    pushData: async items => saved.push(...items),
    addRequest: async request => { queue.push(request); return { wasAlreadyPresent: false } },
    fetch: async url => {
      const cursor = url.searchParams.get(`cursor`)
      cursors.push(cursor)
      assert.equal(url.searchParams.get(`include`), `*`)
      assert.equal(url.searchParams.get(`limit`), `30`)
      if (cursor === `start`) return response({ items: [], nextCursor: `opaque +/&=?` })
      assert.equal(cursor, `opaque +/&=?`)
      return response({ items: [{ id: url.searchParams.get(`makerId`), futureField: true }], nextCursor: null })
    },
  })
  assert.equal(queue.length, 4)
  assert.equal(new Set(queue.map(r => r.uniqueKey)).size, 4)
  assert.deepEqual(saved, [{ id: `canyon`, futureField: true }, { id: `trek`, futureField: true }])
  assert.equal(cursors.length, 4)
})

test(`HTTP failures, invalid responses and incorrect exact IDs fail without saving`, async () => {
  const url = initialRequests(input({ mode: `LIVE` }))[0].url
  const options = { token: `secret`, pushData: () => assert.fail(`must not save`) }
  for (const status of [401, 403, 429, 500]) await assert.rejects(processRequest(url, {
    ...options, fetch: async () => new Response(`secret`, { status }),
  }), new RegExp(`HTTP ${status}`))
  for (const data of [{}, { items: [null] }, { items: [], nextCursor: 1 }, { items: [], nextCursor: `` }, { items: [], nextCursor: `start` }]) {
    await assert.rejects(processRequest(url, { ...options, fetch: async () => response(data) }))
  }
  await assert.rejects(processRequest(url, { ...options, fetch: async () => new Response(`not json`) }), /invalid JSON/)
  await assert.rejects(processRequest(initialRequests(input())[0].url, {
    ...options, fetch: async () => response({ id: `wrong-bike` }),
  }), /unexpected bike/)
})

test(`page persistence precedes queueing and pagination cycles fail`, async () => {
  const url = initialRequests(input({ mode: `LIVE` }))[0].url
  const events = []
  await assert.rejects(processRequest(url, {
    token: `secret`, fetch: async () => response({ items: [{ id: `bike` }], nextCursor: `earlier` }),
    pushData: async () => events.push(`saved`),
    addRequest: async () => { events.push(`queued`); return { wasAlreadyPresent: true } },
  }), /already queued/)
  assert.deepEqual(events, [`saved`, `queued`])
  await assert.rejects(processRequest(url, {
    token: `secret`, fetch: async () => response({ items: [{ id: `bike` }], nextCursor: `next` }),
    pushData: async () => { throw new Error(`dataset failure`) },
    addRequest: () => assert.fail(`must not advance cursor`),
  }), /dataset failure/)
})
