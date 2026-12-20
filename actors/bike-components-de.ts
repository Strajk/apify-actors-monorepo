/**
 * @name: bike-components-bike-components-de-scraper
 * @title: Bike Components (bike-components.de) scraper
 * @description: Collect product names, prices, availability and images from the English EU catalog of bike-components.
 * @overview: img, name, currentPrice, originalPrice, currency, inStock, url
 * @readme: |
 *   Compare offers from [bike-components](https://www.bike-components.com/en-eu/). The shop now redirects bike-components.de to bike-components.com.
 *
 *   ## Run the scraper
 *
 *   1. Start with **TEST** to collect all pages for [100%](https://www.bike-components.com/en-eu/c/brands/100-1204).
 *   2. Open **Output** to compare prices and follow product links. Choose **All fields** to see the shop's product IDs.
 *   3. Use **FULL** to follow the [brand directory](https://www.bike-components.com/en-eu/c/brands-965). This can involve thousands of pages.
 *
 *   The scraper uses Firefox to load catalog pages. For a full crawl, allow enough runtime for the entire directory. The run fails if a page still fails after retries, so check the run status before treating the dataset as complete.
 *
 *   Each row represents a product card. Different colors may share a product path but have distinct `productId` values. Use `pid` to identify them. The scraper reads the listings without opening individual product pages.
 *
 *   **Current price** is the lowest advertised offer, excluding shipping. **Original price** is the crossed-out 30-day comparison price when displayed. Missing prices and unknown availability are null.
 *
 *   Results go to the run's default dataset. To also save to PostgreSQL, supply the connection string and both existing table names in Advanced settings. Disable dataset storage only when using an external destination.
 * @apify.categories: ECOMMERCE
 * @apify.isPublic: true
 * @actor.base: hlidac-shopu
 * */

import { Actor } from "apify"
import { PlaywrightCrawler, MemoryStorage, RequestQueue } from "crawlee"
import type { CheerioCrawlingContext } from "crawlee"
import { firefox } from "playwright"
import { init, parsePrice, save } from "./_utils/common.js"

enum Mode {
  TEST = `TEST`,
  FULL = `FULL`,
}

type Input = {
  /** TEST follows one brand. FULL follows every brand in the EU catalog. */
  mode: Mode,
}

type StorageOptions = {
  APIFY_USE_MEMORY_REQUEST_QUEUE?: boolean,
  APIFY_DONT_STORE_IN_DATASET?: boolean,
  PG_CONNECTION_STRING_NORMALIZED?: string,
  PG_DATA_TABLE?: string,
  PG_DATA_PRICE_TABLE?: string,
}

type Output = {
  /** Shop product ID from the listing URL. @label Product ID */
  pid: string, // e.g. 96763
  /** Product name including the brand. */
  name: string, // e.g. 100% Aerocraft Photochromic Sports Glasses
  /** Product page with the listed variant selected. @label Product URL */
  url: string, // e.g. https://www.bike-components.com/en-eu/p/aerocraft-photochromic-sports-glasses-93522?productId=96763
  /** Primary product image, when available. */
  img: string | null, // e.g. https://bc-live.cdn.scayle.cloud/images/176a5945410004b364562d60fdf04609.jpg?width=600&height=600
  /** Whether the listing is in stock, or null if unknown. */
  inStock: boolean | null, // e.g. true
  /** Current price or the lowest price across options. */
  currentPrice: number | null, // e.g. 149.99
  /** Crossed-out 30-day comparison price, when shown. */
  originalPrice: number | null, // e.g. 159.99
  /** Currency of the advertised offer. */
  currency: string, // e.g. EUR
}

const origin = `https://www.bike-components.com`
const directory = `${origin}/en-eu/c/brands-965`
const sample = `${origin}/en-eu/c/brands/100-1204`

type CatalogItem = {
  url: string,
  name: string,
  image?: { contentUrl?: string, url?: string },
  offers?: {
    priceCurrency: string,
    price?: string | number,
    lowPrice?: string | number,
    availability?: string,
  },
}

type CatalogNode = {
  mainEntity?: { '@type': string, itemListElement: { item: CatalogItem }[] },
}

function productsOnPage ($: CheerioCrawlingContext[`$`]): Output[] {
  if ($(`[data-testid="product-list-empty-state"]`).length) return []

  // JSON-LD separates the offer price from unit prices and handles ranges.
  const cards = $(`article[data-testid="product-item"]`)
  for (const script of $(`script[type="application/ld+json"]`).toArray()) {
    const graph: CatalogNode[] | undefined = JSON.parse($(script).text())[`@graph`]
    const list = graph?.find(node => node.mainEntity?.[`@type`] === `ItemList`)?.mainEntity
    if (!list) continue
    if (!cards.length || list.itemListElement.length !== cards.length) throw new Error(`Incomplete product list`)
    return list.itemListElement.map(({ item }): Output => {
      const url = new URL(item.url, origin)
      const pid = url.searchParams.get(`productId`)
      const offer = item.offers
      if (url.origin !== origin || !pid || !/^\d+$/.test(pid) || !item.name || !offer?.priceCurrency) {
        throw new Error(`Invalid bike-components product`)
      }
      const card = $(`#product-${pid}`)
      if (!card.length) throw new Error(`Missing product card for ${pid}`)
      const previous = card.find(`[data-testid="product-card-lowest-prior-price"] .line-through`).text()
      const price = offer.price ?? offer.lowPrice
      const availability = offer.availability?.split(`/`).pop()
      return {
        pid,
        name: item.name,
        url: url.href,
        img: item.image?.contentUrl ?? item.image?.url ?? null,
        inStock: availability === `InStock` ? true : availability === `OutOfStock` ? false : null,
        currentPrice: price == null || price === `` ? null : Number(price),
        originalPrice: previous ? parsePrice(previous).amount : null,
        currency: offer.priceCurrency,
      }
    })
  }
  throw new Error(`Missing bike-components product list`)
}

void Actor.main(async () => {
  const {
    mode = Mode.TEST, APIFY_USE_MEMORY_REQUEST_QUEUE, APIFY_DONT_STORE_IN_DATASET,
    PG_CONNECTION_STRING_NORMALIZED, PG_DATA_TABLE, PG_DATA_PRICE_TABLE,
  } = await Actor.getInput<Input & StorageOptions>() ?? {}
  if (mode !== Mode.TEST && mode !== Mode.FULL) throw new Error(`Expected TEST or FULL mode`)

  if (PG_CONNECTION_STRING_NORMALIZED) {
    if (!PG_DATA_TABLE || !PG_DATA_PRICE_TABLE) throw new Error(`Provide both PostgreSQL table names`)
    // Only pass database options to the shared helper. The dataset is written once per page below.
    await init({ actorNameOverride: `bike-components-de` }, {
      PG_CONNECTION_STRING_NORMALIZED, PG_DATA_TABLE, PG_DATA_PRICE_TABLE, APIFY_DONT_STORE_IN_DATASET: true,
    })
  }
  const requestQueue = APIFY_USE_MEMORY_REQUEST_QUEUE
    ? await RequestQueue.open(null, { storageClient: new MemoryStorage({ persistStorage: false }) })
    : undefined
  const crawler = new PlaywrightCrawler({
    requestQueue,
    launchContext: { launcher: firefox },
    maxConcurrency: 2,
    maxRequestsPerMinute: 60,
    preNavigationHooks: [async ({ page }, options) => {
      options.waitUntil = `domcontentloaded`
      await page.route(`**/*`, route => {
        const type = route.request().resourceType()
        return [`image`, `font`, `media`].includes(type) ? route.abort() : route.continue()
      })
    }],
    async requestHandler ({ request, parseWithCheerio, crawler, response }) {
      if (response && response.status() >= 400) throw new Error(`Catalog returned HTTP ${response.status()}`)
      const $ = await parseWithCheerio()
      if (request.url === directory) {
        const brands = new Set<string>()
        for (const link of $(`main a[href^="/en-eu/c/brands/"]`).toArray()) {
          const href = $(link).attr(`href`)
          if (href) brands.add(new URL(href, origin).href)
        }
        if (!brands.size) throw new Error(`Empty bike-components brand directory`)
        await crawler.addRequests([...brands])
        return
      }

      const rows = productsOnPage($)
      if (!rows.length) return
      const url = new URL(request.url)
      const page = Number(url.searchParams.get(`page`) ?? 1)
      if (!$(`[data-testid="paginationButton-${page}"][aria-current="page"]`).length && page > 1) {
        throw new Error(`Expected page ${page} for ${url.pathname}`)
      }
      if (PG_CONNECTION_STRING_NORMALIZED) await save(rows)
      if (!APIFY_DONT_STORE_IN_DATASET) await Actor.pushData(rows)
      if ($(`[data-testid="paginationButton-nextPage"]:not([disabled])`).length) {
        url.searchParams.set(`page`, String(page + 1))
        await crawler.addRequests([url.href])
      }
    },
  })
  const { requestsFailed } = await crawler.run([mode === Mode.FULL ? directory : sample])
  if (requestsFailed) throw new Error(`${requestsFailed} catalog requests failed`)
})
