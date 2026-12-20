/**
 * @title: 99spokes (99spokes.com) scraper
 * @description: Export bikes using the official 99 Spokes API. Requires your own API token.
 * @apify.categories: ECOMMERCE
 * @apify.isPublic: false
 * */

import { Actor } from "apify"
import { BasicCrawler, log } from "crawlee"
import { initialRequests, processRequest, validateInput } from "./_utils/99spokes.js"
import type { SecretString } from "./_utils/types.js"

type Input = {
  /** Use your own 99 Spokes API token. @label API token */
  token: SecretString,
  /** Maker IDs to export in LIVE mode. Defaults to canyon. */
  makers?: string[],
  /** TEST fetches three sample bikes. LIVE fetches every page for the selected makers. */
  mode?: `TEST` | `LIVE`,
  debug?: boolean,
}

type Output = {
  /** Bike ID from 99 Spokes. The rest of the upstream bike record is preserved. */
  id: string, // e.g. canyon-grizl-cf-sl-8-2022
  [key: string]: unknown,
}

void Actor.main(async () => {
  const input = validateInput(await Actor.getInput<Input>() ?? {})
  if (input.debug) log.setLevel(log.LEVELS.DEBUG)
  const requestQueue = await Actor.openRequestQueue()
  for (const request of initialRequests(input)) await requestQueue.addRequest(request)

  let failure: Error | undefined
  const crawler = new BasicCrawler({
    requestQueue,
    maxConcurrency: 1,
    // Do not retry credentials or replay partially saved pages on failure.
    maxRequestRetries: 0,
    requestHandler: async ({ request, crawler }) => {
      try {
        await processRequest(request.url, {
          token: input.token,
          pushData: (items: Output | Output[]) => Actor.pushData(items),
          addRequest: (request: { url: string, uniqueKey: string }) => requestQueue.addRequest(request),
        })
      } catch (error) {
        failure = error as Error
        await crawler.autoscaledPool?.abort()
        throw error
      }
    },
  })
  await crawler.run()
  if (failure) throw failure
  log.info(`99 Spokes export finished.`)
})
