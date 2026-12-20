const API = `https://api.github.com/search/repositories`
const PAGE_SIZE = 100
const MAX_PAGES = 10

export function validateInput (input = {}) {
  if (!input || typeof input !== `object` || Array.isArray(input)) throw new Error(`input must be an object`)
  const { queries = [`meteor`], token, debug = false } = input
  if (!Array.isArray(queries) || !queries.length || queries.some(q => typeof q !== `string` || !q.trim())) {
    throw new Error(`queries must be a non-empty array of non-empty strings`)
  }
  if (token !== undefined && (typeof token !== `string` || !token.trim())) throw new Error(`token must be a non-empty string`)
  if (typeof debug !== `boolean`) throw new Error(`debug must be a boolean`)
  return { queries: [...new Set(queries.map(q => q.trim()))], token: token?.trim(), debug }
}

export function rateLimitDelay (headers, now = Date.now()) {
  const retryAfter = headers.get(`retry-after`)
  const seconds = retryAfter === null ? NaN : Number(retryAfter)
  const date = retryAfter === null ? NaN : Date.parse(retryAfter)
  const reset = headers.get(`x-ratelimit-reset`)
  const resetMs = reset === null ? NaN : Number(reset) * 1000
  const delay = Number.isFinite(seconds) ? seconds * 1000
    : Number.isFinite(date) ? date - now
      : Number.isFinite(resetMs) ? resetMs - now : 65_000
  return Math.max(1000, delay + 1000)
}

export function pickRepo (repo) {
  return {
    id: repo.id,
    owner: repo.owner.login,
    name: repo.name,
    url: repo.html_url,
    fork: repo.fork,
    description: repo.description,
    created_at: repo.created_at,
    updated_at: repo.updated_at,
    pushed_at: repo.pushed_at,
    homepage: repo.homepage,
    size: repo.size,
    stars: repo.stargazers_count,
    open_issues: repo.open_issues_count,
    forks: repo.forks_count,
    language: repo.language,
    archived: repo.archived,
    disabled: repo.disabled,
  }
}

// No production consumers: use native fetch, not an SDK compatibility layer.
// GitHub cannot expose >1,000 matches with the same star count using this strategy.
/**
 * @param {string} query
 * @param {object} options
 * @param {(records: ReturnType<typeof pickRepo>[]) => Promise<void>} options.pushData
 * @param {string} [options.token]
 * @param {Set<number>} [options.seen]
 * @param {typeof fetch} [options.fetch]
 * @param {(ms: number) => Promise<void>} [options.sleep]
 * @param {() => number} [options.now]
 * @param {(message: string) => void} [options.warning]
 * @param {number} [options.maxRateLimitRetries]
 */
export async function searchGithubRepos (query, {
  token,
  pushData,
  seen = new Set(),
  fetch: request = globalThis.fetch,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  now = Date.now,
  warning = () => {},
  maxRateLimitRetries = 3,
} = {}) {
  let upperStars
  let saved = 0
  let complete = true
  const headers = { Accept: `application/vnd.github+json`, 'X-GitHub-Api-Version': `2022-11-28` }
  if (token) headers.Authorization = `Bearer ${token}`

  while (true) {
    let total = 0
    let received = 0
    let lastStars
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = new URL(API)
      url.search = new URLSearchParams({
        q: upperStars === undefined ? query : `${query} stars:<=${upperStars}`,
        sort: `stars`, order: `desc`, per_page: String(PAGE_SIZE), page: String(page),
      }).toString()
      let data
      for (let attempt = 0; ; attempt++) {
        const response = await request(url, { headers, signal: AbortSignal.timeout(30_000) })
        data = await response.json()
        if (response.ok) break
        const rateLimited = response.status === 429 || (response.status === 403 && (
          response.headers.get(`x-ratelimit-remaining`) === `0` || /rate limit/i.test(data.message ?? ``)
        ))
        if (!rateLimited || attempt >= maxRateLimitRetries) {
          // Do not retry authentication/permission failures or silently lose a page.
          throw new Error(`GitHub search failed (${response.status}): ${data.message ?? response.statusText}`)
        }
        const delay = rateLimitDelay(response.headers, now())
        if (delay > 15 * 60_000) throw new Error(`GitHub rate-limit wait exceeds 15 minutes`)
        warning(`GitHub rate limit: retrying page ${page} in ${Math.ceil(delay / 1000)} seconds`)
        await sleep(delay)
      }
      if (!Array.isArray(data.items) || !Number.isFinite(data.total_count)) throw new Error(`Invalid GitHub search response`)
      if (data.incomplete_results) {
        complete = false
        warning(`GitHub returned incomplete results for "${query}"`)
      }
      total = data.total_count
      received += data.items.length
      if (!data.items.length) {
        if (received < total) {
          complete = false
          warning(`GitHub returned an empty page before all results for "${query}"`)
        }
        break
      }
      lastStars = data.items.at(-1).stargazers_count
      if (!Number.isInteger(lastStars) || lastStars < 0) throw new Error(`Invalid repository star count`)
      const batch = [...new Map(data.items.map(repo => [repo.id, repo])).values()].filter(repo => !seen.has(repo.id))
      if (batch.length) {
        await pushData(batch.map(pickRepo))
        batch.forEach(repo => seen.add(repo.id))
        saved += batch.length
      }
      if (received >= total) break
    }
    if (received >= total || lastStars === undefined) break
    if (upperStars === lastStars || lastStars === 0) {
      complete = false
      warning(`GitHub's 1,000-result cap truncates repositories with ${lastStars} stars for "${query}"`)
      if (lastStars === 0) break
      upperStars = lastStars - 1
    } else {
      // Include the boundary again so repositories tied at that star count aren't skipped.
      upperStars = lastStars
    }
  }
  return { saved, complete }
}
