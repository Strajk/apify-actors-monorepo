const API_URL = `https://api.99spokes.com/v1/bikes`
const TEST_IDS = [
  `canyon-precedeon-6-st-2022`,
  `canyon-torque-29-al-6-2022`,
  `canyon-grizl-cf-sl-8-2022`,
]

export function validateInput(input = {}) {
  if (!input || typeof input !== `object` || Array.isArray(input)) throw new Error(`Input must be an object`)
  if (typeof input.token !== `string` || !input.token.trim()) throw new Error(`Provide your own 99 Spokes API token in input.token`)
  const { makers = [`canyon`], mode = `TEST`, debug = false } = input
  if (!Array.isArray(makers) || !makers.length || makers.some(maker => typeof maker !== `string` || !/^[a-z0-9-]+$/.test(maker))) {
    throw new Error(`makers must be a nonempty array of maker IDs`)
  }
  if (![`TEST`, `LIVE`].includes(mode)) throw new Error(`mode must be TEST or LIVE`)
  if (typeof debug !== `boolean`) throw new Error(`debug must be a boolean`)
  return { token: input.token.trim(), makers: [...new Set(makers)], mode, debug }
}

function requestFor(url) {
  // Cursor values are opaque: retain their exact encoding for queue deduplication.
  return { url: url.toString(), uniqueKey: url.toString() }
}

export function initialRequests({ makers, mode }) {
  if (mode === `TEST`) return TEST_IDS.map(id => requestFor(new URL(`${API_URL}/${id}?include=*`)))
  return makers.map(maker => {
    const url = new URL(API_URL)
    url.search = new URLSearchParams({ makerId: maker, cursor: `start`, limit: `30`, include: `*` }).toString()
    return requestFor(url)
  })
}

export async function processRequest(rawUrl, { token, pushData, addRequest, fetch: fetcher = globalThis.fetch }) {
  const url = new URL(rawUrl)
  if (url.origin !== new URL(API_URL).origin || !url.pathname.startsWith(`/v1/bikes`)) throw new Error(`Unexpected 99 Spokes API URL`)
  const response = await fetcher(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: `application/json` },
    signal: AbortSignal.timeout(30_000),
    redirect: `error`,
  })
  // Do not log response bodies: upstream errors may contain credentials.
  if (!response.ok) throw new Error(`99 Spokes API returned HTTP ${response.status}${[401, 403].includes(response.status) ? `; check your token and API permissions` : ``}`)
  let data
  try { data = await response.json() } catch { throw new Error(`99 Spokes API returned invalid JSON`) }
  if (url.pathname !== `/v1/bikes`) {
    const id = decodeURIComponent(url.pathname.slice(`/v1/bikes/`.length))
    if (!data || data.id !== id) throw new Error(`99 Spokes API returned an unexpected bike`)
    await pushData(data)
    return
  }
  if (!data || !Array.isArray(data.items) || data.items.some(item => !item || typeof item.id !== `string`) ||
      (data.nextCursor != null && (typeof data.nextCursor !== `string` || !data.nextCursor.length))) {
    throw new Error(`99 Spokes API returned an invalid bike page`)
  }
  if (data.nextCursor === url.searchParams.get(`cursor`)) throw new Error(`99 Spokes API repeated its pagination cursor`)
  if (data.items.length) await pushData(data.items)
  // Follow nextCursor even on short or empty pages; the API can reduce page sizes.
  if (data.nextCursor) {
    url.searchParams.set(`cursor`, data.nextCursor)
    const queued = await addRequest(requestFor(url))
    if (queued?.wasAlreadyPresent) throw new Error(`99 Spokes API returned an already queued pagination cursor`)
  }
}
