import { CheerioCrawler, createCheerioRouter } from 'crawlee'
import { load } from 'cheerio'

const ROOTS = new Set([`road-bikes`, `gravel-bikes`, `mountain-bikes`, `electric-bikes`, `hybrid-bikes`, `outlet-bikes`])
const text = value => String(value ?? ``).replace(/\s+/g, ` `).trim()
const array = value => value == null ? [] : Array.isArray(value) ? value : [value]

export function validateCanyonInput (input = {}) {
  if (!input || typeof input !== `object` || Array.isArray(input)) throw new Error(`Input must be an object`)
  const { mode = `FULL`, baseUrl = `https://www.canyon.com/en-cz/`, urls = [], debug = false, maxRequests = 1000 } = input
  if (![`FULL`, `TEST_LIST`, `TEST_ITEM`].includes(mode)) throw new Error(`Unknown Canyon mode`)
  const base = new URL(baseUrl)
  if (base.origin !== `https://www.canyon.com` || !/^\/[a-z]{2}-[a-z]{2}\/$/.test(base.pathname)) throw new Error(`baseUrl must be a Canyon locale URL, e.g. https://www.canyon.com/en-cz/`)
  if (!Array.isArray(urls) || urls.some(url => typeof url !== `string`)) throw new Error(`urls must be an array of strings`)
  if (typeof debug !== `boolean`) throw new Error(`debug must be a boolean`)
  if (!Number.isInteger(maxRequests) || maxRequests < 1) throw new Error(`maxRequests must be a positive integer`)
  const seeds = [...new Set(urls.map(url => {
    const normalized = canyonUrl(url, base.href)
    if (!normalized || (mode === `TEST_ITEM` ? !productId(normalized) : productId(normalized))) throw new Error(`Invalid ${mode} seed URL: ${url}`)
    return normalized
  }))]
  if (mode === `TEST_ITEM` && !seeds.length) throw new Error(`TEST_ITEM requires at least one product URL`)
  return { mode, baseUrl: base.href, urls: seeds, debug, maxRequests }
}

export function productId (url) {
  return new URL(url).pathname.match(/\/(\d+)\.html$/)?.[1] ?? null
}

export function canyonUrl (href, baseUrl) {
  try {
    const base = new URL(baseUrl), url = new URL(href, base)
    const relative = url.pathname.slice(base.pathname.length)
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) || !ROOTS.has(relative.split(`/`)[0])) return null
    if (relative.startsWith(`outlet-bikes/gear/`)) return null
    if (!productId(url.href) && !url.pathname.endsWith(`/`)) return null
    url.search = ``; url.hash = ``
    return url.href
  } catch { return null }
}

export function discoverLinks ($, baseUrl) {
  const products = new Map(), categories = new Set()
  $(`a[href]`).each((i, el) => {
    const url = canyonUrl($(el).attr(`href`), baseUrl)
    if (!url) return
    const pid = productId(url)
    if (pid) products.set(pid, url)
    else categories.add(url)
  })
  return { products: [...products.values()], categories: [...categories] }
}

export function listingUrl (url, start = 0, pageSize = 24) {
  const result = new URL(url)
  result.search = new URLSearchParams({ start: String(start), sz: String(pageSize), format: `ajax` }).toString()
  return result.href
}

export function parseAmount (raw) {
  if (raw == null || text(raw) === ``) return null
  let number = text(raw).replace(/[^\d.,-]/g, ``)
  if (!number || number.includes(`-`)) return null
  if (/^\d{1,3}([.,]\d{3})+([.,]\d{2})?$/.test(number)) {
    const decimal = number.match(/[.,](\d{2})$/)
    number = decimal ? number.slice(0, -3).replace(/[.,]/g, ``) + `.` + decimal[1] : number.replace(/[.,]/g, ``)
  } else number = number.replace(`,`, `.`)
  const amount = Number(number)
  return Number.isFinite(amount) ? amount : null
}

function schemas ($) {
  const nodes = []
  const walk = value => {
    if (!value || typeof value !== `object`) return
    if (Array.isArray(value)) return value.forEach(walk)
    nodes.push(value)
    Object.values(value).forEach(walk)
  }
  $(`script[type="application/ld+json"]`).each((i, el) => {
    try { walk(JSON.parse($(el).text())) } catch { /* Some marketing blocks contain malformed JSON. */ }
  })
  return nodes
}

export function parseComponents ($, structured = []) {
  const components = []
  $(`.allComponents__sectionSpecListItem`).each((i, el) => {
    const name = text($(el).find(`.allComponents__sectionSpecListItemTitle`).text())
    const lines = $(el).find(`.allComponents__specItemList > li, ul > li`).map((j, li) => text($(li).text())).get().filter(Boolean)
    if (name && lines[0]) components.push({ name, value: lines[0], details: lines.slice(1) })
  })
  if (!components.length) {
    for (const property of structured) {
      if (text(property.name) && text(property.value)) components.push({ name: text(property.name), value: text(property.value), details: [] })
    }
  }
  // Preserve unknown labels and distinct front/rear parts instead of overwriting fields.
  return components
}

export function parseProduct ($, url) {
  const pid = productId(url)
  const nodes = schemas($)
  const structured = nodes.find(node => array(node[`@type`]).includes(`ProductGroup`))
    ?? nodes.find(node => array(node[`@type`]).includes(`Product`)) ?? {}
  // ProductGroup names exclude promotional badges embedded in the visible heading.
  const name = text(structured.name) || text($(`h1`).first().text())
  if (!pid || !name) throw new Error(`Not a Canyon product page: ${url}`)
  const offers = nodes.filter(node => array(node[`@type`]).includes(`Offer`))
  const prices = offers.filter(offer => offer.price != null && text(offer.price)).map(offer => Number(offer.price)).filter(price => Number.isFinite(price) && price >= 0)
  const currency = offers.find(offer => offer.priceCurrency)?.priceCurrency
    ?? text($(`.productDescription__priceSale`).first().text()).match(/\b[A-Z]{3}\b/)?.[0] ?? null
  const availability = offers.map(offer => String(offer.availability ?? ``).split(`/`).at(-1)).filter(Boolean)
  const knownAvailability = availability.filter(value => [`InStock`, `LimitedAvailability`, `OutOfStock`, `SoldOut`, `PreOrder`, `BackOrder`, `Discontinued`].includes(value))
  const stock = knownAvailability.length ? knownAvailability.some(value => [`InStock`, `LimitedAvailability`].includes(value)) : null
  const image = array(structured.image)[0]
  return {
    pid, name, family: name.split(/\s/)[0], url,
    img: typeof image === `string` ? image : image?.url ?? $(`meta[property="og:image"]`).attr(`content`) ?? $(`.productHeroCarousel__picture img`).first().attr(`src`) ?? null,
    currentPrice: parseAmount($(`.productDescription__priceSale`).first().text()) ?? (prices.length ? Math.min(...prices) : null),
    originalPrice: parseAmount($(`.productDescription__priceOriginal, .productDescription__priceOld, .productDescription__priceRegular`).first().text()),
    currency, inStock: stock,
    components: parseComponents($, array(structured.additionalProperty)),
  }
}

export function componentsUrl (baseUrl, pid) {
  const base = new URL(baseUrl)
  const [language, country] = base.pathname.split(`/`)[1].split(`-`)
  return new URL(`/on/demandware.store/Sites-RoW-Site/${language}_${country.toUpperCase()}/Product-IncludeComponents?pid=${encodeURIComponent(pid)}`, base.origin).href
}

/**
 * @param {{ baseUrl: string, mode?: string, urls?: string[], maxRequests?: number }} input
 * @param {object} options
 * @param {(item: ReturnType<typeof parseProduct>) => Promise<void>} options.pushData
 * @param {import('crawlee').Configuration} [options.configuration]
 * @param {number} [options.pageSize]
 * @param {boolean} [options.fetchComponents]
 */
export function createCanyonCrawler ({ baseUrl, mode = `FULL`, urls = [], maxRequests = 1000 }, {
  pushData, configuration, pageSize = 24, fetchComponents = true,
} = {}) {
  const router = createCheerioRouter()
  const savedIds = new Set(), pageFingerprints = new Set()
  const summary = { products: 0, failedRequests: 0, complete: true }
  let fatalError
  const enqueue = (crawler, urls, label) => crawler.addRequests(urls.map(url => ({ url, userData: { label } })))
  router.addHandler(`INDEX`, async ({ $, crawler }) => {
    const links = discoverLinks($, baseUrl)
    if (!links.categories.length && !links.products.length) throw new Error(`No Canyon bike categories or products found; check markup`)
    await enqueue(crawler, links.categories.map(url => listingUrl(url, 0, pageSize)), `LIST`)
    await enqueue(crawler, links.products, `ITEM`)
  })
  router.addHandler(`LIST`, async ({ $, request, crawler, log }) => {
    const { products, categories } = discoverLinks($, baseUrl)
    if (mode === `FULL`) await enqueue(crawler, categories.map(url => listingUrl(url, 0, pageSize)), `LIST`)
    if (!products.length) return
    const category = new URL(request.url).pathname
    const fingerprint = `${category}|${products.map(productId).sort().join(`,`)}`
    if (pageFingerprints.has(fingerprint)) {
      summary.complete = false
      log.warning(`Repeated Canyon listing page; stopping pagination: ${request.url}`)
      return
    }
    pageFingerprints.add(fingerprint)
    await enqueue(crawler, products, `ITEM`)
    // Inline promos reduce the product count, so a short page doesn't prove the end.
    // Probe the next offset; stop on an empty page or a repeated fingerprint.
    const start = Number(new URL(request.url).searchParams.get(`start`) ?? 0)
    await enqueue(crawler, [listingUrl(request.url, start + pageSize, pageSize)], `LIST`)
  })
  router.addHandler(`ITEM`, async ({ $, request, sendRequest, log }) => {
    const item = parseProduct($, canyonUrl(request.url, baseUrl) ?? request.url)
    if (savedIds.has(item.pid)) return
    if (!item.components.length && fetchComponents) {
      const result = await sendRequest({ url: componentsUrl(baseUrl, item.pid), throwHttpErrors: false })
      if (result.statusCode !== 404 && result.statusCode !== 200) throw new Error(`Canyon components request failed (${result.statusCode})`)
      if (result.statusCode === 200) item.components = parseComponents(load(result.body))
    }
    if (!item.components.length) {
      summary.complete = false
      log.warning(`No components found for ${item.pid}`)
    }
    await pushData(item)
    savedIds.add(item.pid)
    summary.products++
  })
  const crawler = new CheerioCrawler({
    requestHandler: router,
    maxConcurrency: 1,
    maxRequestsPerMinute: 60,
    maxRequestRetries: 0,
    maxSessionRotations: 0,
    maxRequestsPerCrawl: maxRequests,
    onSkippedRequest: async () => { summary.complete = false },
    failedRequestHandler: async ({ crawler }, error) => {
      summary.failedRequests++; summary.complete = false
      fatalError = error
      await crawler.autoscaledPool?.abort()
    },
  }, configuration)
  const seeds = urls.length ? urls : mode === `TEST_LIST` ? [new URL(`gravel-bikes/`, baseUrl).href] : [baseUrl]
  return {
    crawler, summary,
    async run () {
      // Explicit FULL category seeds must paginate even when they have no self-link.
      // Only the default locale homepage needs INDEX discovery first.
      const seedLabel = mode === `TEST_ITEM` ? `ITEM` : mode === `TEST_LIST` || urls.length ? `LIST` : `INDEX`
      await enqueue(crawler, seeds.map(url => seedLabel === `LIST` ? listingUrl(url, 0, pageSize) : url), seedLabel)
      await crawler.run()
      if (fatalError) throw fatalError
      const queueInfo = await crawler.requestQueue.getInfo()
      if (queueInfo && queueInfo.handledRequestCount < queueInfo.totalRequestCount) summary.complete = false
      if (!summary.products) throw new Error(`Canyon crawl produced no products`)
      return summary
    },
  }
}
