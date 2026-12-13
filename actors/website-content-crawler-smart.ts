/**
 * @title: Smart website content crawler
 * @description: Extracts readable article or main-page text from supplied URLs, with bounded same-origin link discovery.
 * @readme: >
 *   Provide urls as an array of HTTP(S) page URLs. maxDepth defaults to 1; use 0 to scrape only the supplied pages.
 *   maxRequests defaults to 50. Links stay on the supplied origins; tracking parameters, fragments and common binary assets are ignored.
 *   Article extraction uses @extractus/article-extractor on already downloaded HTML. Non-article pages fall back to main/body text without navigation and scripts.
 *   Canonical pages are deduplicated. Output includes title, plain text, description, author, published date, image and extraction method.
 *   Robots.txt is respected. CRAWL_SUMMARY reports saved pages, extraction methods and incomplete runs caused by limits or skipped pages.
 *   Request or extraction failures fail the run. JavaScript-only pages are not silently presented as extracted content.
 *   No browser rendering, database writes, or legacy runtime configuration is used.
 * @apify.categories: AUTOMATION
 * @apify.isPublic: true
 * */

import { Actor } from "apify"
import { log } from "crawlee"
import { createSmartCrawler, validateSmartInput } from "./_utils/smart-content.js"

type Input = {
  urls: string[],
  maxRequests?: number,
  maxDepth?: number,
  debug?: boolean,
}

type Output = {
  url: string,
  canonicalUrl: string,
  title: string,
  text: string,
  description: string | null,
  author: string | null,
  published: string | null,
  image: string | null,
  method: string,
}

void Actor.main(async () => {
  const input = validateSmartInput(await Actor.getInput() as Input ?? {})
  if (input.debug) log.setLevel(log.LEVELS.DEBUG)
  // No production consumers: keep this dataset-only, without legacy persistence paths.
  const { run, summary } = createSmartCrawler(input, { pushData: record => Actor.pushData(record) })
  try {
    await run()
  } finally {
    await Actor.setValue(`CRAWL_SUMMARY`, summary)
  }
})
