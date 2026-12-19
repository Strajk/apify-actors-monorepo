/**
 * @name: cyklobazar-cyklobazar-cz-scraper-rss
 * @title: Cyklobazar.cz Scraper & RSS Feed
 * @description: Track new bikes and components on Cyklobazar.cz. Extract asking prices in CZK and EUR, compare listings, or subscribe to a filtered search via RSS.
 * @overview: listing, price, priceCurrency, pubDate, link
 * @outputFile.latest: latest.html Latest listings
 * @outputFile.feed: feed.xml RSS feed
 * @readme: |
 *   Follow a specific bike model or watch a category for new listings. Each run collects current, unpinned offers and keeps your search filters across pages.
 *
 *   ## Try a search
 *
 *   1. Open [Canyon Strive listings](https://www.cyklobazar.cz/vsechny-kategorie?q=canyon%20strive) or set your own filters on Cyklobazar.cz.
 *   2. Copy the first results page into **Listing URLs** and click **Start**. Category and seller pages work too. The actor follows pagination automatically.
 *   3. Open **Latest listings** to browse the 100 newest offers. Click a title to see the original listing. **Results** keeps the full dataset, including descriptions and the original price text. Overlapping searches return each listing once.
 *
 *   For example, a listing showing `3 999 €` produces `price` of `3999` and `priceCurrency` of `EUR`. Prices are never converted. An ambiguous price such as `dohodou` stays in `priceRaw` with a null amount and currency. An explicit zero remains zero.
 *
 *   ## Subscribe via RSS
 *
 *   **RSS feed** is a snapshot of the 100 newest offers. For automatic updates, save the search as an Apify task, schedule it and run it once. In your RSS reader, add the following URL with your task ID and a token scoped to read the results. A failed crawl leaves the previous successful feed in place.
 *
 *   `https://api.apify.com/v2/actor-tasks/TASK_ID/runs/last/key-value-store/records/feed.xml?status=SUCCEEDED&token=TOKEN`
 *
 *   Keep the feed URL private. Anyone with the URL can use its token. Only give it to a reader you trust.
 *
 *   Existing subscriptions using `dataset/items?status=SUCCEEDED&format=rss` still work and include every result. Both feeds use stable listing IDs. Dates are stored in UTC and displayed in Prague time in **Latest listings**. When the creation time is missing, the actor uses midnight in Prague on the image upload date.
 * @apify.categories: ECOMMERCE
 * @apify.isPublic: true
 * */

import { Actor } from "apify"
import { CheerioCrawler } from "crawlee"

type Input = {
  /** Paste first-page search, category or seller URLs from https://www.cyklobazar.cz. Keep your filters and leave out vp-page. The actor follows all pages automatically. @label Listing URLs */
  urls: { url: string }[], // e.g. https://www.cyklobazar.cz/vsechny-kategorie?q=canyon%20strive
}

type Output = {
  /** Listing name without the price. */
  listing: string, // e.g. Canyon Strive CF 2018
  /** RSS title with the advertised price in brackets when available. @label RSS title */
  title: string, // e.g. Canyon Strive CF 2018 [3999€]
  /** Numeric asking price, or null if the amount is missing or ambiguous. */
  price: number | null, // e.g. 3999
  /** CZK or EUR, or null when the currency is unknown. @label Currency */
  priceCurrency: string | null, // e.g. EUR
  /** Price as shown on the listing, including the currency when present. @label Original price text */
  priceRaw: string, // e.g. 3 999 €
  /** Listing description followed by any available location, brand and seller tags. */
  description: string, // e.g. Carbon frame, size M [@Brno #Canyon]
  /** Absolute URL of the listing. @label Listing URL */
  link: string, // e.g. https://www.cyklobazar.cz/inzerat/123456/
  /** Stable listing ID used to deduplicate RSS entries. @label Listing ID */
  guid: string, // e.g. 123456
  /** ISO timestamp of the listing, falling back to the image upload date. @label Published @format date */
  pubDate: string, // e.g. 2022-06-22T14:36:00.000Z
}

const BASE_URL = `https://www.cyklobazar.cz`
const PREVIEW_SIZE = 100
const pragueTime = new Intl.DateTimeFormat(`en-GB`, {
  timeZone: `Europe/Prague`, year: `numeric`, month: `2-digit`, day: `2-digit`,
  hour: `2-digit`, minute: `2-digit`, hourCycle: `h23`,
})

Actor.main(async () => {
  const input = await Actor.getInput<Input>()
  const {
    urls = [{ url: `https://www.cyklobazar.cz/vsechny-kategorie?q=canyon%20strive` }],
  } = input ?? {}

  if (!Array.isArray(urls) || urls.length === 0) throw new Error(`Provide at least one URL`)
  for (const entry of urls) {
    let url: URL
    try {
      url = new URL(entry?.url)
    } catch {
      throw new Error(`Invalid URL: ${entry?.url}`)
    }
    if (url.origin !== BASE_URL || url.username || url.password) {
      throw new Error(`URL must use ${BASE_URL}: ${entry.url}`)
    }
    if (url.searchParams.has(`vp-page`)) {
      throw new Error(`Use the first page without the vp-page parameter: ${entry.url}`)
    }
  }

  const requestQueue = await Actor.openRequestQueue()
  for (const { url } of urls) {
    await requestQueue.addRequest({ url })
  }

  const seen = new Set<string>()
  const latest: Output[] = []
  function remember (rows: Output[]) {
    latest.push(...rows)
    latest.sort((a, b) => b.pubDate.localeCompare(a.pubDate) || a.guid.localeCompare(b.guid))
    latest.splice(PREVIEW_SIZE)
  }
  // On migration the queue and dataset survive, but the in-memory index does not.
  const dataset = await Actor.openDataset<Output>()
  await dataset.forEach(async row => {
    seen.add(row.guid)
    remember([row])
  })

  const crawler = new CheerioCrawler({
    requestQueue,
    async requestHandler ({ request, $ }) {
      const pageUrl = new URL(request.url)
      if (!pageUrl.searchParams.has(`vp-page`)) {
        // Match numbered pages only, excluding the "next" button.
        const totalPages = Number.parseInt($(`[class=paginator__item] .cb-btn`).last().text(), 10)
        for (let page = 2; page <= totalPages; page++) {
          pageUrl.searchParams.set(`vp-page`, String(page))
          await requestQueue.addRequest({ url: pageUrl.href })
        }
      }

      const offers = $(`.layout__main .cb-offer-list .cb-offer[href^="/inzerat/"]`)
      if (!offers.length) {
        const summary = $(`.layout__main .condition-filter__section`).text()
        if (/Nalezeno inzerátů:\s*0\b/i.test(summary)) return
        throw new Error(`Could not recognize a Cyklobazar listing page`)
      }
      const records = new Map<string, Output>()
      offers.not(`.cb-offer--is-pinned`).each((_, el) => {
        const offer = $(el)
        const urlRel = offer.attr(`href`)
        const id = urlRel?.match(/^\/inzerat\/([^/]+)(?:\/|$)/)?.[1]
        if (!id || seen.has(id)) return
        const title = offer.find(`h4`).text().trim()
        if (!title) throw new Error(`Missing title for listing ${id}`)

        const dateRaw = offer.find(`.cb-time-ago`)
          .attr(`title`) // Vytvořeno 31. 5. 2022, 14:36
          ?.trim()
          ?.replace(`Vytvořeno `, ``)
        let date = dateFromString(dateRaw)
        // Profile cards omit the creation time; retain the upload-date fallback.
        if (!date) {
          const imgSrc = offer.find(`.cb-offer__photo img`).attr(`src`)
          const match = imgSrc?.match(/\/uploads\/items\/(\d+)\/(\d+)\/(\d+)\//)
          if (match) {
            const [, year, month, day] = match
            date = dateFromString(`${day}. ${month}. ${year}, 00:00`)
          }
        }
        if (!date) throw new Error(`Missing publication and image date for listing ${id}`)
        const desc = offer.find(`.cb-offer__desc`).text().trim()
        const priceRaw = offer.find(`.cb-offer__price`).text().trim()
        const price = priceRaw.replace(/\s/g, ``)
        const location = offer.find(`.cb-offer__tag-location, .cb-offer__vertical-location`).text().trim()
        const brand = offer.find(`.cb-offer__tag-brand`).text().trim()
        const user = offer.find(`.cb-offer__tag-user`).text().trim()
          || request.url.match(/\/u\/\w+\/([\w-]+)/)?.[1] || ``
        const tags = [location && `@${location}`, brand && `#${brand}`, user && `~${user}`].filter(Boolean)
        records.set(id, {
          listing: title,
          title: price ? `${title} [${price}]` : title,
          description: tags.length ? `${desc} [${tags.join(` `)}]`.trim() : desc,
          link: `${BASE_URL}${urlRel}`,
          guid: id,
          pubDate: date.toISOString(),
          ...priceFields(priceRaw),
        })
      })
      if (!records.size) return
      // Reserve IDs before yielding to concurrent searches. Release them for a retry on failure.
      const rows = [...records.values()]
      for (const id of records.keys()) seen.add(id)
      try {
        await Actor.pushData(rows)
      } catch (error) {
        for (const id of records.keys()) seen.delete(id)
        throw error
      }
      remember(rows)
    },
  })
  const { requestsFailed } = await crawler.run()
  if (requestsFailed) throw new Error(`${requestsFailed} listing pages failed. Refusing to publish an incomplete feed.`)
  await Actor.setValue(`feed.xml`, rssFeed(latest), { contentType: `application/rss+xml; charset=utf-8` })
  await Actor.setValue(`latest.html`, listingPage(latest, seen.size), { contentType: `text/html; charset=utf-8` })
})

// The website uses Czech local time; actor containers commonly run in UTC.
function dateFromString (dateString: string | undefined): Date | null {
  const match = dateString?.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}),\s*(\d{1,2}):(\d{2})$/)
  if (!match) return null
  const [, day, month, year, hour, minute] = match.map(Number)
  const target = Date.UTC(year, month - 1, day, hour, minute)
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null
  if (new Date(target).getUTCDate() !== day) return null
  let timestamp = target
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(pragueTime.formatToParts(timestamp).map(p => [p.type, p.value]))
    const local = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute)
    if (local === target) return new Date(timestamp)
    timestamp += target - local
  }
  return null
}

// Only unambiguous amounts may participate in price filters.
function priceFields(raw: string | null | undefined) {
  const priceRaw = typeof raw === `string` ? raw.trim() : ``;
  const normalized = priceRaw.replace(/[\u00a0\u202f]/g, ` `);
  const match = normalized.match(/^(\d+|\d{1,3}(?: \d{3})+)(?:[,.](\d{1,2}))?\s*(Kč|CZK|€|EUR)$/i);
  if (!match) return { price: null, priceCurrency: null, priceRaw };
  const amount = Number(match[1].replace(/ /g, ``) + (match[2] ? `.` + match[2] : ``));
  if (!Number.isFinite(amount) || amount > Number.MAX_SAFE_INTEGER) {
    return { price: null, priceCurrency: null, priceRaw };
  }
  return {
    price: amount,
    priceCurrency: /^(Kč|CZK)$/i.test(match[3]) ? `CZK` : `EUR`,
    priceRaw,
  };
}

// Listing text is untrusted. Keep markup inert both in the browser and in feed readers.
function escapeMarkup (text: string) {
  return text.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, ``)
    .replaceAll(`&`, `&amp;`).replaceAll(`<`, `&lt;`).replaceAll(`>`, `&gt;`).replaceAll(`"`, `&quot;`)
}

function rssFeed (rows: Output[]) {
  // RSS descriptions contain HTML inside XML, so each layer needs its own escaping.
  const items = rows.map(row => `<item>
  <title>${escapeMarkup(row.title)}</title>
  <link>${escapeMarkup(row.link)}</link>
  <guid isPermaLink="false">${escapeMarkup(row.guid)}</guid>
  <pubDate>${new Date(row.pubDate).toUTCString()}</pubDate>
  <description>${escapeMarkup(escapeMarkup(row.description))}</description>
</item>`)
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Cyklobazar.cz</title>
<link>${BASE_URL}/</link>
<description>Latest listings matching your Cyklobazar.cz search</description>
${items.join(`\n`)}
</channel></rss>`
}

function listingPage (rows: Output[], total: number) {
  const date = new Intl.DateTimeFormat(`en-GB`, {
    timeZone: `Europe/Prague`, dateStyle: `medium`, timeStyle: `short`,
  })
  const count = total > rows.length ? `Newest ${rows.length} of ${total}` : `${total} ${total === 1 ? `listing` : `listings`}`
  const items = rows.map(row => `<li>
    <a target="_blank" rel="noopener noreferrer" href="${escapeMarkup(row.link)}">${escapeMarkup(row.listing)}</a>
    <strong>${escapeMarkup(row.priceRaw || `—`)}</strong>
    <time datetime="${row.pubDate}">${date.format(new Date(row.pubDate))}</time>
  </li>`)
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Latest listings · Cyklobazar.cz</title>
<style>
  :root { color-scheme: light dark; --ink: #101c29; --paper: #fff; --muted: #566578; --line: #e0e5eb }
  @media (prefers-color-scheme:dark) { :root { --ink: #f0f3f6; --paper: #101c29; --muted: #afbecc; --line: #314052 } }
  body { margin: auto; padding: 1.25rem; max-width: 62rem; font: 1rem/1.45 system-ui; color: var(--ink); background: var(--paper) }
  header { display: flex; flex-wrap: wrap; gap: .5rem 1rem; align-items: center; justify-content: space-between }
  h1 { margin: 0; font-size: 1.15rem; letter-spacing: -.03em }
  mark { padding: .2em .45em; background: #ffdf32; color: #101c29; border-radius: .35em }
  small, time { color: var(--muted); font-size: .85rem }
  ol { padding: 0; list-style: none }
  li { border-top: 1px solid var(--line); display: grid; gap: .25rem 1rem; grid-template-columns: 1fr auto 10rem; align-items: baseline; padding: .9rem 0 }
  a { color: inherit; font-weight: 600; overflow-wrap: anywhere; text-decoration: underline solid var(--line); text-underline-offset: .2em }
  a:hover, a:focus-visible { text-decoration-color: #e2ae00 }
  strong, time { text-align: right; font-variant-numeric: tabular-nums }
  strong { max-width: 12rem; overflow-wrap: anywhere }
  @media (max-width: 42rem) {
    li { grid-template-columns: 1fr auto }
    strong { max-width: 35vw }
    time { grid-column: 1 / -1; text-align: left }
  }
</style></head>
<body><main><header><h1><mark>Cyklobazar.cz</mark></h1>
<small>${count} · Prague time</small></header>
${total ? `<ol>${items.join(`\n`)}</ol>` : `<p>No listings matched your search.</p>`}
</main></body></html>`
}
