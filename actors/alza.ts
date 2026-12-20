/**
 * @title: Alza (alza.cz/sk) scraper
 * @description: Scrapes Alza products, prices, images and availability through the mobile app API.
 * @readme: >
 *   Uses the mobile API because website listings reject HTTP crawlers even with residential proxies.
 *   Inspired by https://github.com/topmonks/hlidac-shopu/pull/3688.
 *   Supports CZ and SK. TEST and SINGLE default to microphones; FULL discovers the category tree.
 *   startUrls accepts category URLs; categoryIds accepts numeric category IDs. Either overrides discovery.
 *   Prices are per piece, including public discount codes; variant groups use the selected variant's price.
 *   maxRequestsPerCrawl can intentionally truncate a verification run. Proxy configuration is optional.
 * @apify.categories: ECOMMERCE
 * @apify.isPublic: true
 * */

import { Actor } from "apify"
import { HttpCrawler } from "crawlee"
import { init, niceCrawlerOptions, parsePrice, save } from "./_utils/common.js"

enum MODE {
  TEST = `TEST`,
  FULL = `FULL`,
  SINGLE = `SINGLE`,
}

enum Country {
  CZ = `CZ`,
  SK = `SK`,
}

type Input = {
  /** Use TEST for a sample category or FULL for category discovery. */
  mode?: MODE,
  /** Select the Czech or Slovak storefront. Category URLs must match this choice. */
  country?: Country,
  debug?: boolean,
  /** Category page URLs to crawl instead of discovering categories. @label Category URLs */
  startUrls?: string[],
  /** Numeric category IDs to include alongside any supplied URLs. */
  categoryIds?: number[],
  /** Stop after this many requests to limit a test run. */
  maxRequestsPerCrawl?: number,
  proxyConfiguration?: { useApifyProxy?: boolean, apifyProxyGroups?: string[], apifyProxyCountry?: string, proxyUrls?: string[] },
}

type Output = {
  /** Product ID as displayed by the shop. */
  pid: string,
  /** Product name. */
  name: string,
  /** Product page URL. */
  url: string,
  /** Product image URL. */
  img: string | null,
  /** Whether the listing indicates stock, or null if availability is missing. */
  inStock: boolean | null,
  /** Displayed price after any lower public coupon price is applied. */
  currentPrice: number,
  /** Higher comparison price, or null if no discount is shown. */
  originalPrice: number | null,
  /** Currency code for both prices. */
  currency: string,
}

const APP_USER_AGENT = `okhttp/4.12.0;unknown/Generic_Android-x86_64;13;en_GB;2025.17.0;436;0;cz.alza.eshop`
const SHOPS = {
  CZ: { origin: `https://www.alza.cz`, language: `cs-CZ`, currency: `CZK`, decimals: 0, stock: /skladem/i },
  SK: { origin: `https://www.alza.sk`, language: `sk-SK`, currency: `EUR`, decimals: 2, stock: /na sklade/i },
}

type ApiProduct = {
  id: number,
  name: string,
  url: string,
  img?: string | null,
  avail?: string | null,
  price?: string | null,
  priceNoCurrency?: number | null,
  cprice?: string | null,
  cashBackItems?: { type: number, price?: string }[] | null,
}

function priceOrNull (value?: string | null) {
  const { amount } = parsePrice(value ?? ``)
  return Number.isFinite(amount) ? amount : null
}

export function productFromApi (item: ApiProduct, country: Country): Output | null {
  const shop = SHOPS[country]
  // Unavailable products can legitimately have no displayed price.
  if (!item?.price || typeof item.priceNoCurrency !== `number` || !Number.isFinite(item.priceNoCurrency) || item.priceNoCurrency <= 0) return null
  if (!item.id || !item.name || !item.url) throw new Error(`Incomplete Alza product`)
  const scale = 10 ** shop.decimals
  const mainPrice = Math.round(item.priceNoCurrency * scale) / scale
  // Only type 2 is a public coupon; cashback, trade-in and membership offers are conditional.
  const coupon = priceOrNull(item.cashBackItems?.find(offer => offer.type === 2)?.price)
  const currentPrice = coupon !== null && coupon > 0 && coupon < mainPrice ? coupon : mainPrice
  const comparison = priceOrNull(item.cprice) ?? (currentPrice < mainPrice ? mainPrice : null)
  return {
    pid: String(item.id),
    name: item.name,
    url: new URL(item.url, shop.origin).href,
    img: item.img ? new URL(item.img, shop.origin).href : null,
    inStock: typeof item.avail === `string` ? shop.stock.test(item.avail) : null,
    currentPrice,
    originalPrice: comparison !== null && comparison > currentPrice ? comparison : null,
    currency: shop.currency,
  }
}

type MenuEntry = {
  cat_type: string,
  type?: string,
  self?: { href?: string, appLink?: string },
}

export function childCategories (json: { data?: MenuEntry[] }) {
  if (!Array.isArray(json.data)) throw new Error(`Invalid Alza categories response`)
  const children = new Map<number, { id: number, section: boolean, related: boolean }>()
  for (const entry of json.data) {
    if (entry.cat_type !== `CATEGORY`) continue
    // Menu entry IDs can differ from the actual target category ID.
    const id = Number(entry.self?.href?.match(/\/categor(?:y|ies)\/(\d+)/)?.[1])
    if (!id) continue
    children.set(id, {
      id,
      section: entry.self?.appLink !== `catalogCategory`,
      related: entry.type !== `sub` || Boolean(children.get(id)?.related),
    })
  }
  return [...children.values()]
}

export function categoryIdFromUrl (value: string, country: Country) {
  const url = new URL(value)
  if (url.hostname.replace(/^www\./, ``) !== `alza.${country.toLowerCase()}`) throw new Error(`Category URL must match country ${country}`)
  const id = Number(url.pathname.match(/\/(\d+)(?:-p\d+)?\.htm$/)?.[1])
  if (!id) throw new Error(`Expected an Alza category URL: ${url}`)
  return id
}

void Actor.main(async () => {
  const { mode = MODE.TEST, country = Country.CZ, categoryIds, startUrls, maxRequestsPerCrawl, proxyConfiguration, ...rest } = await Actor.getInput() as Input ?? {}
  const shop = SHOPS[country]
  if (!shop) throw new Error(`Mobile API supports CZ and SK; unsupported country: ${country}`)
  if (!Object.values(MODE).includes(mode)) throw new Error(`Unsupported Alza mode: ${mode}`)
  const ids = [...(categoryIds ?? []), ...(startUrls ?? []).map(url => categoryIdFromUrl(url, country))]
  if (ids.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new Error(`categoryIds must contain positive integer IDs`)
  await init({ actorNameOverride: `alza` }, rest)

  function apiRequest (path: string, label: string, userData: Record<string, unknown> = {}, payload?: object) {
    return {
      url: `${shop.origin}/${path}${path.includes(`?`) ? `&` : `?`}country=${country}`,
      method: payload ? `POST` as const : `GET` as const,
      payload: payload ? JSON.stringify(payload) : undefined,
      headers: {
        'user-agent': APP_USER_AGENT,
        accept: `application/json`,
        'accept-language': shop.language,
        'content-type': `application/json; charset=utf-8`,
      },
      userData: { label, ...userData },
    }
  }
  function childrenRequest (id: number, section = false) {
    return { ...apiRequest(`services/restservice.svc/v1/category/${id}?t=CATEGORY&p=0`, `CHILDREN`, { section, categoryId: id }), uniqueKey: `children-${id}` }
  }
  function listingRequest (id: number, page = 1, via?: number, forced = false) {
    return {
      ...apiRequest(`services/restservice.svc/v2/products?categoryId=${id}`, `PRODUCTS`, { categoryId: id, page, via, forced }, {
        filterParameters: { id, type: `CATEGORY`, typeId: 0, orderBy: 5, page, availabilityType: 0, selectedBranches: [], sendPrices: false, params: [], producers: [], useRatingThreshold: false },
      }),
      uniqueKey: `products-${id}-${page}${via ? `-via-${via}` : ``}`,
    }
  }

  // Listings overlap. Persist successful product IDs so migrations keep deduplication.
  const state = await Actor.getValue(`ALZA_STATE`) as { ids: string[] } ?? { ids: [] }
  const handled = new Set(state.ids)
  const persist = () => Actor.setValue(`ALZA_STATE`, { ids: [...handled] })
  Actor.on(`persistState`, persist)
  let failed = 0
  const crawler = new HttpCrawler({
    ...niceCrawlerOptions,
    maxRequestRetries: 2,
    maxRequestsPerCrawl,
    proxyConfiguration: proxyConfiguration ? await Actor.createProxyConfiguration(proxyConfiguration) : undefined,
    persistCookiesPerSession: false,
    preNavigationHooks: [(_context, options) => { options.useHeaderGenerator = false }],
    async requestHandler ({ request, json }) {
      if (!json || json.err) throw new Error(`Alza API error at ${request.url}`)
      const { label, categoryId, section, page, via, forced, product } = request.userData
      if (label === `FLOORS` || label === `CHILDREN`) {
        const children = childCategories(json)
        if (label === `FLOORS` && !children.length) throw new Error(`No Alza categories discovered`)
        const requests = children.map(child => {
          if (child.section) return childrenRequest(child.id, true)
          if (section || label === `FLOORS`) return listingRequest(child.id)
          if (child.related) return listingRequest(child.id, 1, categoryId)
          return childrenRequest(child.id)
        })
        await crawler.addRequests(requests)
        return
      }
      if (label === `DETAIL`) {
        if (handled.has(product.pid)) return
        const variant = productFromApi(json.data, country)
        if (variant) {
          // Keep the group ID/URL while using the price of the variant selected on its page.
          await save([{ ...variant, pid: product.pid, url: product.url, name: product.name, img: product.img }])
          handled.add(product.pid)
        }
        return
      }
      if (!Array.isArray(json.data) || !Number.isFinite(json.total)) throw new Error(`Invalid Alza listing response`)
      if (page === 1) {
        const isSection = !json.total && !json.breadcrumbs?.length
        const parent = json.breadcrumbs?.at(-2)?.category
        const parentId = Number((parent?.meta?.href ?? parent?.clientAction?.href)?.match(/\/categor(?:y|ies)\/(\d+)/)?.[1])
        // Child listings are already contained in their parent. Related categories need their own listing.
        if (!forced && !isSection && parent?.clientAction?.appLink === `catalogCategory` && parentId !== via) return
        await crawler.addRequests([childrenRequest(categoryId, isSection)])
        const pages = Math.ceil(json.total / 25)
        const requests = []
        for (let page = 2; page <= pages; page++) requests.push(listingRequest(categoryId, page))
        await crawler.addRequests(requests)
      }
      const products = new Map<string, Output>()
      const details = []
      for (const item of json.data) {
        if (handled.has(String(item.id))) continue
        const product = productFromApi(item, country)
        if (!product) continue
        if (item.variant_type === 1) {
          details.push({ ...apiRequest(`api/router/legacy/catalog/product/${product.pid}`, `DETAIL`, { product }), uniqueKey: `detail-${product.pid}` })
        } else products.set(product.pid, product)
      }
      // Prioritize variant details over the remainder of a large category.
      await crawler.addRequests(details, { forefront: true })
      await save([...products.values()])
      for (const id of products.keys()) handled.add(id)
    },
    async failedRequestHandler ({ request, log }) {
      failed++
      log.error(`Alza request failed: ${request.url}`, { errors: request.errorMessages })
    },
  })
  let requests
  if (ids.length) {
    requests = ids.map(id => listingRequest(id, 1, undefined, true))
  } else if (mode === MODE.FULL) {
    requests = [apiRequest(`services/restservice.svc/v1/floors`, `FLOORS`)]
  } else {
    requests = [listingRequest(18843339, 1, undefined, true)]
  }
  await crawler.run(requests)
  await persist()
  if (failed) throw new Error(`${failed} Alza requests failed; output is incomplete`)
  if (!handled.size) throw new Error(`No Alza products scraped`)
})
