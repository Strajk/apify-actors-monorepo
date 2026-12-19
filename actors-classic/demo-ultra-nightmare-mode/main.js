import { Actor } from "apify"
import { BasicCrawler, createBasicRouter } from "crawlee"

const router = createBasicRouter()
router.addHandler(`INDEX`, async ({ crawler, request }) => {
  // BasicCrawler uses these URLs as queue identifiers; nothing is fetched.
  await crawler.addRequests([`1`, `fail`, `2`].map(id => ({
    url: new URL(`products/${id}`, request.url).href,
    label: `PRODUCT`,
    userData: { id },
  })))
})

router.addHandler(`PRODUCT`, async ({ request }) => {
  const { id } = request.userData
  if (id === `fail`) throw new Error(`Simulated product failure`)
  await Actor.pushData({ id, status: `SUCCEEDED` })
})

void Actor.main(async () => {
  const crawler = new BasicCrawler({
    requestHandler: router,
    maxConcurrency: 1,
    maxRequestRetries: 0,
    async failedRequestHandler ({ request }, error) {
      await Actor.pushData({ id: request.userData.id, status: `FAILED`, error: error.message })
    },
  })
  await crawler.run([{ url: `https://example.invalid/`, label: `INDEX` }])
})
