/**
 * @title: Bike shop deals banner monitor
 * @description: Detects changes to selected bike-shop banners by comparing readable text, links and images with saved snapshots.
 * @readme: >
 *   Checks one page per selected shop, without following links or rendering JavaScript.
 *   shops selects built-in targets; omit it to check all targets. targets optionally replaces the presets with an object keyed by shop name, each containing url and selector.
 *   First observations produce BASELINE records; later observations produce UNCHANGED or CHANGED records.
 *   Changing a target URL or selector establishes a new baseline instead of reporting a site change.
 *   stateStoreName defaults to bike-deals-monitor, a named Apify key-value store shared across runs. Use a distinct name for independent monitors and do not overlap runs against the same store.
 *   State advances only after all targets and dataset writes succeed. Missing or empty selectors and HTTP failures fail the run; failed checks never erase baselines.
 *   Built-in selectors can become outdated. Override targets when shop markup changes.
 *   Bike24 may return an Akamai challenge instead of its homepage; this HTTP-only monitor cannot complete browser challenges, and changing selectors will not resolve that block.
 *   This monitors banner changes, not individual product prices, and does not send notifications or schedule itself.
 * @apify.categories: ECOMMERCE, AUTOMATION
 * @apify.isPublic: true
 * */

import { Actor } from "apify"
import { createHash } from "node:crypto"
import { CheerioCrawler, log } from "crawlee"
import type { CheerioCrawlingContext } from "crawlee"

type Input = {
  /** Shop names to check. Omit this field to use all configured targets. */
  shops?: string[],
  /** Override the presets with an object keyed by shop name. Each entry needs a URL and a CSS selector. */
  targets?: Record<string, { url: string, selector: string }>,
  /** Name of the key-value store that holds previous snapshots. Use a distinct name for each independent monitor. */
  stateStoreName?: string,
  debug?: boolean,
}

type Output = {
  /** Configured shop name. */
  shop: string,
  /** Monitored page URL. */
  url: string,
  /** CSS selector used to locate banner regions. */
  selector: string,
  /** Comparison with the previous successful check for the same URL and selector. */
  status: `BASELINE` | `UNCHANGED` | `CHANGED`,
  /** Time of this check in UTC. */
  checkedAt: string,
  /** Time of the previous check, or null on a new baseline. */
  previousCheckedAt: string | null,
  /** Previous snapshot hash, or null on a new baseline. */
  previousHash: string | null,
  /** Hash of the current banner snapshot. */
  contentHash: string,
  /** Text, links and images grouped by matching banner region. */
  snapshot: BannerRegion[],
}

type Target = { name: string, url: string, selector: string }
type BannerRegion = {
  text: string,
  links: string[],
  images: { src: string, alt: string }[],
}
type SnapshotState = {
  configHash: string,
  contentHash: string,
  checkedAt: string,
  snapshot: BannerRegion[],
}
type MonitorState = Record<string, SnapshotState>

const shops: NonNullable<Input[`targets`]> = {
  // Only the first banner grid is the homepage hero; later grids contain categories.
  'bike-discount-de': { url: `https://www.bike-discount.de/en`, selector: `.home-banner-container:first .banner-slider-content` },
  'bike24-com': { url: `https://www.bike24.com/`, selector: `.homepage__hero` },
  'bike-components-de': { url: `https://www.bike-components.de/en/`, selector: `#grid-content-head .playout-original` },
  'bergfreunde-eu': { url: `https://www.bergfreunde.eu/`, selector: `#noticeteaser, .teaser-wrapper` },
  'bikero-cz': { url: `https://www.bikero.cz/`, selector: `#EshopHomeUserContent .slide img[src], #EshopHomeUserContent .slide img[data-src]` },
}

const hash = (value: unknown) => createHash(`sha256`).update(JSON.stringify(value)).digest(`hex`)
const clean = (value: unknown) => String(value ?? ``).replace(/\s+/g, ` `).trim()

function validateMonitorInput (input: Input = {}) {
  if (!input || typeof input !== `object` || Array.isArray(input)) throw new Error(`Input must be an object`)
  const { targets = shops, shops: selected = Object.keys(targets ?? {}), stateStoreName = `bike-deals-monitor`, debug = false } = input
  if (!targets || typeof targets !== `object` || Array.isArray(targets)) throw new Error(`targets must be an object keyed by shop name`)
  if (!Array.isArray(selected) || !selected.length || selected.some(name => typeof name !== `string` || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(name))) throw new Error(`shops must be a non-empty array of names`)
  if (typeof stateStoreName !== `string` || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(stateStoreName)) throw new Error(`Invalid stateStoreName`)
  if (typeof debug !== `boolean`) throw new Error(`debug must be a boolean`)
  const entries = [...new Set(selected)].map(name => {
    const target = Object.hasOwn(targets, name) ? targets[name] : null
    if (!target || typeof target.url !== `string` || typeof target.selector !== `string` || !target.selector.trim()) throw new Error(`Missing URL or selector for shop: ${name}`)
    const url = new URL(target.url)
    if (![`http:`, `https:`].includes(url.protocol) || url.username || url.password) throw new Error(`Invalid target URL: ${name}`)
    url.hash = ``
    return { name, url: url.href, selector: target.selector.trim() }
  })
  if (entries.length > 20) throw new Error(`Monitor at most 20 targets per run`)
  return { entries, stateStoreName, debug }
}

function absoluteUrl (value: string | undefined, base: string): string | null {
  if (!value) return null
  try {
    const url = new URL(value, base)
    if (![`http:`, `https:`].includes(url.protocol)) return null
    url.hash = ``
    return url.href
  } catch { return null }
}

function bannerSnapshot ($: CheerioCrawlingContext[`$`], selector: string, url: string): BannerRegion[] {
  // Akamai can return HTTP 200 with a challenge instead of the shop's HTML.
  if ($(`iframe[src*="up-static.bike24.com/akamai-loading-screen"]`).length) {
    throw new Error(`Akamai challenge returned instead of shop content: ${url}. Changing the banner selector cannot resolve this block.`)
  }
  const regions = $(selector)
  if (!regions.length) throw new Error(`Banner selector matched nothing: ${selector}`)
  const snapshot = regions.map((i, el) => {
    const region = $(el).clone()
    region.find(`script, style, noscript, template`).remove()
    const links = region.find(`a[href]`).add(region.filter(`a[href]`)).map((j, a) => absoluteUrl($(a).attr(`href`), url)).get().filter((value): value is string => Boolean(value))
    const images = region.find(`img`).add(region.filter(`img`)).map((j, img) => ({
      src: absoluteUrl($(img).attr(`data-src`) || $(img).attr(`src`) || $(img).attr(`srcset`)?.split(`,`)[0]?.trim().split(/\s+/)[0], url),
      alt: clean($(img).attr(`alt`)),
    })).get().filter((image): image is { src: string, alt: string } => Boolean(image.src))
    const parentLink = $(el).closest(`a[href]`).attr(`href`)
    const parentUrl = absoluteUrl(parentLink, url)
    if (parentUrl) links.push(parentUrl)
    return { text: clean(region.text()), links: [...new Set(links)], images }
  }).get()
  if (!snapshot.some(region => region.text || region.links.length || region.images.length)) throw new Error(`Matched banner regions contain no observable text, links or images`)
  return snapshot
}

function compareSnapshot (target: Target, snapshot: BannerRegion[], previous?: SnapshotState, checkedAt = new Date().toISOString()): { record: Output, state: SnapshotState } {
  const configHash = hash({ url: target.url, selector: target.selector })
  const contentHash = hash(snapshot)
  const baseline = previous?.configHash === configHash
  const status = !baseline ? `BASELINE` : previous.contentHash === contentHash ? `UNCHANGED` : `CHANGED`
  return {
    record: { shop: target.name, url: target.url, selector: target.selector, status, checkedAt, previousCheckedAt: baseline ? previous.checkedAt : null, previousHash: baseline ? previous.contentHash : null, contentHash, snapshot },
    state: { configHash, contentHash, checkedAt, snapshot },
  }
}

void Actor.main(async () => {
  const input = validateMonitorInput(await Actor.getInput() as Input ?? {})
  if (input.debug) log.setLevel(log.LEVELS.DEBUG)
  const store = await Actor.openKeyValueStore(input.stateStoreName)
  const previous = await store.getValue<MonitorState>(`SNAPSHOTS`) ?? {}
  if (typeof previous !== `object` || Array.isArray(previous)) throw new Error(`Invalid saved monitor state`)
  const nextState = { ...previous }
  const summary = { baseline: 0, changed: 0, unchanged: 0, failedRequests: 0 }
  const statusCounters = { BASELINE: `baseline`, CHANGED: `changed`, UNCHANGED: `unchanged` } as const
  let failure: Error | undefined
  const crawler = new CheerioCrawler({
    async requestHandler ({ $, request }: CheerioCrawlingContext<{ target: Target }>) {
      const target = request.userData.target
      const snapshot = bannerSnapshot($, target.selector, request.loadedUrl ?? target.url)
      const result = compareSnapshot(target, snapshot, previous[target.name])
      await Actor.pushData(result.record)
      nextState[target.name] = result.state
      summary[statusCounters[result.record.status]]++
    },
    maxConcurrency: 1,
    maxRequestsPerMinute: 30,
    maxRequestRetries: 0,
    maxSessionRotations: 0,
    failedRequestHandler: async ({ crawler }, error) => {
      failure = error
      summary.failedRequests++
      await crawler.autoscaledPool?.abort()
    },
  })
  try {
    await crawler.run(input.entries.map(target => ({ url: target.url, uniqueKey: target.name, userData: { target } })))
    if (failure) throw failure
    // Advance the baseline only after every target and dataset write succeeded.
    await store.setValue(`SNAPSHOTS`, nextState)
  } finally {
    await Actor.setValue(`MONITOR_SUMMARY`, summary)
  }
})
