import { CheerioCrawler, createCheerioRouter } from 'crawlee'
import { load } from 'cheerio'
import { extractFromHtml } from '@extractus/article-extractor'

const excluded = /\.(pdf|zip|gz|jpg|jpeg|png|gif|webp|svg|mp4|mp3|woff2?|css|js)$/i
const normalizeText = text => text.replace(/[ \t]+/g, ` `).replace(/\s*\n\s*/g, `\n`).replace(/\n{3,}/g, `\n\n`).trim()

export function normalizeUrl (value, base) {
  try {
    if (typeof value !== `string` || !value.trim()) return null
    const url = new URL(value, base)
    if (![`http:`, `https:`].includes(url.protocol) || url.username || url.password || excluded.test(url.pathname)) return null
    url.hash = ``
    for (const key of [...url.searchParams.keys()]) if (/^utm_|^(fbclid|gclid)$/i.test(key)) url.searchParams.delete(key)
    url.searchParams.sort()
    return url.href
  } catch { return null }
}

export function validateSmartInput (input = {}) {
  if (!input || typeof input !== `object` || Array.isArray(input)) throw new Error(`Input must be an object`)
  const { urls, maxRequests = 50, maxDepth = 1, debug = false } = input
  if (!Array.isArray(urls) || !urls.length || urls.some(url => typeof url !== `string` || !normalizeUrl(url))) throw new Error(`urls must contain at least one valid HTTP(S) page URL`)
  if (!Number.isInteger(maxRequests) || maxRequests < 1) throw new Error(`maxRequests must be a positive integer`)
  if (!Number.isInteger(maxDepth) || maxDepth < 0) throw new Error(`maxDepth must be a non-negative integer`)
  if (typeof debug !== `boolean`) throw new Error(`debug must be a boolean`)
  return { urls: [...new Set(urls.map(url => normalizeUrl(url)))], maxRequests, maxDepth, debug }
}

function plainText (html) {
  const $ = load(html)
  $(`script, style, noscript, iframe, svg, template`).remove()
  $(`br`).replaceWith(`\n`)
  $(`p, div, section, li, h1, h2, h3, h4, blockquote, tr`).append(`\n`)
  return normalizeText($(`body`).text())
}

export async function extractContent (html, url) {
  const $ = load(html)
  // Extract from the already fetched HTML; never fetch the page a second time.
  const article = await extractFromHtml(html, url)
  let content = article?.content ? plainText(article.content) : ``
  let method = `article`
  if (!content) {
    method = `fallback`
    $(`script, style, noscript, nav, header, footer, aside, form, iframe, svg, template, [hidden], [aria-hidden="true"]`).remove()
    const main = $(`main`).first()
    content = plainText(main.length ? main.html() ?? `` : $(`body`).html() ?? ``)
  }
  if (!content) throw new Error(`No readable content at ${url}; JavaScript-only pages require a browser crawler`)
  const canonical = normalizeUrl($(`link[rel="canonical"]`).attr(`href`), url)
  return {
    url,
    canonicalUrl: canonical && new URL(canonical).origin === new URL(url).origin ? canonical : url,
    title: article?.title || $(`h1`).first().text().trim() || $(`title`).text().trim(),
    text: content,
    description: article?.description || $(`meta[name="description"]`).attr(`content`) || null,
    author: article?.author || null,
    published: article?.published || null,
    image: article?.image || $(`meta[property="og:image"]`).attr(`content`) || null,
    method,
  }
}

/**
 * @param {ReturnType<typeof validateSmartInput>} input
 * @param {object} options
 * @param {(record: Awaited<ReturnType<typeof extractContent>>) => Promise<void>} options.pushData
 * @param {import('crawlee').Configuration} [options.configuration]
 * @param {boolean} [options.respectRobotsTxtFile]
 */
export function createSmartCrawler (input, { pushData, configuration, respectRobotsTxtFile = true } = {}) {
  const origins = new Set(input.urls.map(url => new URL(url).origin))
  const saved = new Set()
  const summary = { pages: 0, articlePages: 0, fallbackPages: 0, failedRequests: 0, complete: true }
  const router = createCheerioRouter()
  let failure
  router.addDefaultHandler(async ({ $, request, crawler, body }) => {
    const url = normalizeUrl(request.loadedUrl ?? request.url)
    if (!url || !origins.has(new URL(url).origin)) throw new Error(`Redirect left the allowed origins: ${request.url}`)
    const result = await extractContent(body.toString(), url)
    if (!saved.has(result.canonicalUrl)) {
      await pushData(result)
      saved.add(result.canonicalUrl)
      summary.pages++
      if (result.method === `article`) summary.articlePages++
      else summary.fallbackPages++
    }
    const depth = request.userData.depth ?? 0
    if (depth >= input.maxDepth) return
    const urls = new Set()
    $(`a[href]`).each((i, el) => {
      const next = normalizeUrl($(el).attr(`href`), url)
      if (next && origins.has(new URL(next).origin)) urls.add(next)
    })
    await crawler.addRequests([...urls].map(url => ({ url, userData: { depth: depth + 1 } })))
  })
  const crawler = new CheerioCrawler({
    requestHandler: router,
    maxConcurrency: 1,
    maxRequestsPerMinute: 60,
    maxRequestsPerCrawl: input.maxRequests,
    maxRequestRetries: 0,
    maxSessionRotations: 0,
    respectRobotsTxtFile,
    onSkippedRequest: async () => { summary.complete = false },
    failedRequestHandler: async ({ crawler }, error) => {
      failure = error
      summary.failedRequests++; summary.complete = false
      // Stop on a failed page instead of hiding broken access or returning success.
      await crawler.autoscaledPool?.abort()
    },
  }, configuration)
  return {
    summary,
    async run () {
      await crawler.run(input.urls.map(url => ({ url, userData: { depth: 0 } })))
      if (failure) throw failure
      const queue = await crawler.requestQueue.getInfo()
      if (queue && queue.handledRequestCount < queue.totalRequestCount) summary.complete = false
      if (!summary.pages) throw new Error(`No readable pages were scraped`)
      return summary
    },
  }
}
