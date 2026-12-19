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
  /** FULL discovers categories. TEST_LIST crawls category pages. TEST_ITEM crawls only supplied product URLs. */
  mode?: MODE,
  /** Canyon locale homepage, including the final slash. Defaults to https://www.canyon.com/en-cz/. */
  baseUrl?: string,
  /** Use category URLs for listing runs or product URLs for TEST_ITEM. All URLs must match the selected locale. */
  urls?: string[],
  debug?: boolean,
  /** Maximum number of requests. Defaults to 1,000. */
  maxRequests?: number,
}

type Output = {
  /** Product ID as displayed by the shop. */
  pid: string,
  /** Product name. */
  name: string,
  /** First word of the product name. */
  family: string,
  /** Product page URL. */
  url: string,
  /** Product image URL. */
  img: string | null,
  /** Displayed sale price, falling back to the lowest offer. */
  currentPrice: number | null,
  /** Original price before discounts, when available. */
  originalPrice: number | null,
  /** Currency code for both prices. */
  currency: string | null,
  /** Whether any offer is in stock, or null if availability is unknown. */
  inStock: boolean | null,
  /** Component labels, values and detail lines in page order. */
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
