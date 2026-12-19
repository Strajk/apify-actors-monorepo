import { Actor } from "apify"
import { RequestQueue } from "crawlee"
import { MemoryStorage } from "@crawlee/memory-storage"

void Actor.main(async () => {
  const { mode = `PERSISTENT` } = await Actor.getInput() ?? {}
  if (![`PERSISTENT`, `MEMORY`].includes(mode)) throw new Error(`mode must be PERSISTENT or MEMORY`)

  const queue = mode === `MEMORY`
    ? await RequestQueue.open(`demo-memory`, { storageClient: new MemoryStorage({ persistStorage: false }) })
    : await Actor.openRequestQueue(`demo-persistent`)

  // The URL is a queue identifier only: this demo never fetches it.
  const request = { url: `https://example.invalid/fixture` }
  const first = await queue.addRequest(request)
  const second = await queue.addRequest(request)
  await Actor.setValue(`QUEUE_RESULT`, {
    mode,
    firstAlreadyPresent: first.wasAlreadyPresent,
    secondAlreadyPresent: second.wasAlreadyPresent,
  })
})
