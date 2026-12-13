/**
 * @title: Canyon bicycle and component scraper
 * @description: Scrapes Canyon bicycles, prices, availability and all component specifications for one locale.
 * @readme: >
 *   FULL discovers bike categories from the locale homepage and follows listing pagination.
 *   TEST_LIST crawls supplied category URLs (defaults to the locale's gravel-bikes category).
 *   TEST_ITEM requires product URLs and only scrapes those products.
 *   baseUrl defaults to https://www.canyon.com/en-cz/. URLs must stay in that locale.
 *   Outputs one record per product ID, including raw component labels, values and details.
 *   Unknown component labels and distinct front/rear parts are preserved rather than overwritten.
 *   inStock means at least one variant is currently in stock. Unknown price or stock is null.
 *   maxRequests defaults to 1000. CRAWL_SUMMARY flags request-limit or repeated-page truncation and missing components.
 *   Data is saved only to the Apify dataset; no database or legacy runtime configuration is used.
 * @apify.categories: ECOMMERCE
 * @apify.isPublic: true
 * */

import { Actor } from "apify"
import { log } from "crawlee"
import { createCanyonCrawler, validateCanyonInput } from "./_utils/canyon.js"

enum MODE {
  FULL = `FULL`,
  TEST_LIST = `TEST_LIST`,
  TEST_ITEM = `TEST_ITEM`,
}

type Input = {
  mode?: MODE,
  baseUrl?: string,
  urls?: string[],
  debug?: boolean,
  maxRequests?: number,
}

type Output = {
  pid: string,
  name: string,
  family: string,
  url: string,
  img: string | null,
  currentPrice: number | null,
  originalPrice: number | null,
  currency: string | null,
  inStock: boolean | null,
  components: { name: string, value: string, details: string[] }[],
}

void Actor.main(async () => {
  const input = validateCanyonInput(await Actor.getInput() as Input ?? {})
  if (input.debug) log.setLevel(log.LEVELS.DEBUG)
  // No users or production data: use a clean dataset-only actor, without legacy DB init.
  const { run, summary } = createCanyonCrawler(input, { pushData: item => Actor.pushData(item) })
  try {
    await run()
  } finally {
    await Actor.setValue(`CRAWL_SUMMARY`, summary)
  }
})
