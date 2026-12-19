/**
 * @title: CSFD (csfd.cz) charts scraper
 * @description: Scrapes movie metadata from the ČSFD best-films chart.
 * @readme: >
 *   TEST (default) visits up to four chart pages and queues up to five films per page.
 *   FULL follows all chart pagination. Missing optional movie details are returned as null or empty lists.
 * @apify.isPublic: false
 * */

import { Actor } from "apify"
import { CheerioCrawler, log } from "crawlee"
import type { CheerioCrawlingContext } from "crawlee"

enum MODE {
  TEST = `TEST`,
  FULL = `FULL`,
}

type Input = {
  /** TEST visits up to four chart pages and five films per page. FULL follows every chart page. */
  mode?: MODE,
  debug?: boolean,
}

type Output = {
  /** Poster image URL. */
  image: string | null,
  /** Film page URL. */
  url: string,
  /** Film title. */
  name: string,
  /** Release year. */
  year: number | null,
  /** Aggregate rating reported by ČSFD. */
  ratingValue: number | null,
  /** Number of ratings. */
  ratingCount: number | null,
  /** Running time in minutes. */
  duration: number | null,
  /** Director names. */
  directors: string[],
  /** Cast names. */
  actors: string[],
}

type Person = { name?: string }
const chart = new URL(`https://www.csfd.cz/zebricky/filmy/nejlepsi/`)
const numeric = (value: unknown) => {
  const num = typeof value === `number` || (typeof value === `string` && value.trim()) ? Number(value) : NaN
  return Number.isFinite(num) ? num : null
}
const names = (value?: Person | Person[]) => (Array.isArray(value) ? value : value ? [value] : [])
  .flatMap(person => typeof person?.name === `string` && person.name ? [person.name] : [])

function minutes (duration: unknown) {
  const match = typeof duration === `string` && duration.match(/^PT(?=\d)(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
  return match ? Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0) + Number(match[3] ?? 0) / 60 : null
}

function chartLinks ($: CheerioCrawlingContext[`$`], selector: string, page: string, limit: number | undefined) {
  const urls = new Set<string>()
  for (const link of $(selector).toArray()) {
    const href = $(link).attr(`href`)
    if (!href) continue
    if (!URL.canParse(href, page)) continue
    const url = new URL(href, page)
    if (url.origin !== chart.origin) continue
    url.hash = ``
    urls.add(url.href)
  }
  return [...urls].slice(0, limit)
}

void Actor.main(async () => {
  const { mode = MODE.TEST, debug = false } = await Actor.getInput<Input>() ?? {}
  if (![MODE.TEST, MODE.FULL].includes(mode)) throw new Error(`mode must be TEST or FULL`)
  if (debug) log.setLevel(log.LEVELS.DEBUG)
  const limited = mode === MODE.TEST

  const crawler = new CheerioCrawler({
    maxConcurrency: 1,
    maxRequestsPerCrawl: limited ? 24 : undefined,
    async requestHandler ({ request, $, crawler }) {
      if (request.label === `LIST`) {
        const page = request.loadedUrl ?? request.url
        const lists = new URL(page).searchParams.has(`from`) ? []
          : chartLinks($, `.box-more-bar-charts a[href*="?from="]`, page, limited ? 3 : undefined)
        const movies = chartLinks($, `.article-content-toplist .film-title-name`, page, limited ? 5 : undefined)
        await crawler.addRequests([
          ...lists.map(url => ({ url, label: `LIST` })),
          ...movies.map(url => ({ url, label: `MOVIE` })),
        ])
        return
      }

      const raw = $(`.main-movie > script[type="application/ld+json"]`).first().html()
      const movie = raw ? JSON.parse(raw) : null
      if (typeof movie?.name !== `string` || !movie.name.trim()) throw new Error(`Missing movie metadata: ${request.url}`)
      const output: Output = {
        url: request.url,
        name: movie.name,
        year: typeof movie.dateCreated === `string` ? numeric(movie.dateCreated.match(/^\d{4}(?=-|$)/)?.[0]) : numeric(movie.dateCreated),
        duration: minutes(movie.duration),
        ratingValue: numeric(movie.aggregateRating?.ratingValue),
        ratingCount: numeric(movie.aggregateRating?.ratingCount),
        image: typeof movie.image === `string` ? movie.image : null,
        directors: names(movie.director),
        actors: names(movie.actor),
      }
      await Actor.pushData(output)
    },
  })

  await crawler.run([{ url: chart.href, label: `LIST` }])
})
