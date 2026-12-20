/**
 * @title: GitHub repository search
 * @description: Search GitHub repositories with star-sorted pagination, duplicate removal, and rate-limit recovery. Can retrieve more than 1,000 matches, but cannot guarantee complete results for crowded star-count buckets.
 * @readme: >
 *   Uses GitHub's repository search API, sorted by descending stars.
 *   Searches successive overlapping star ranges to go beyond the API's 1,000-result cap.
 *   Repository IDs are deduplicated across pages, star ranges, and queries.
 *   More than 1,000 matches at one star count can still be truncated; warnings and SEARCH_SUMMARY report this.
 *   GitHub's incomplete_results flag also marks the search incomplete.
 *   Supply a GitHub token for higher rate limits. Authentication and permission failures stop the run.
 * @apify.categories: AUTOMATION
 * @apify.isPublic: true
 * */

import { Actor } from "apify"
import { BasicCrawler, log } from "crawlee"
import { searchGithubRepos, validateInput } from "./_utils/github-search.js"
import type { SecretString } from "./_utils/types.js"

type Input = {
  /** One GitHub repository search per entry. You can include qualifiers such as language:typescript. */
  queries: string[],
  /** Optional GitHub token for higher API rate limits. @label GitHub token */
  token?: SecretString,
  debug?: boolean,
}

type Output = {
  /** Numeric GitHub repository ID. */
  id: number,
  /** Login of the owning account or organization. */
  owner: string,
  /** Repository name without the owner. */
  name: string,
  /** Repository page URL. */
  url: string,
  /** Whether the repository is a fork. */
  fork?: boolean,
  /** Repository description. */
  description?: string | null,
  /** Project homepage URL. */
  homepage?: string | null,
  /** Repository size in KiB. */
  size?: number,
  /** Number of stargazers. */
  stars: number,
  /** Open issues and pull requests combined. */
  open_issues?: number,
  /** Number of forks. */
  forks?: number,
  /** Primary programming language. */
  language?: string | null,
  /** Whether the owner archived the repository. */
  archived?: boolean,
  /** Whether GitHub disabled the repository. */
  disabled?: boolean,
  /** Repository creation time. */
  created_at?: string,
  /** Last repository update time. */
  updated_at?: string,
  /** Time of the most recent push. */
  pushed_at?: string | null,
}

void Actor.main(async () => {
  const { queries, token, debug } = validateInput(await Actor.getInput() as Input ?? {})
  if (debug) log.setLevel(log.LEVELS.DEBUG)
  if (!token) log.warning(`Anonymous GitHub searches have low rate limits. Supply a token for larger searches.`)
  const seen = new Set<number>()
  const summaries: ({ query: string } & Awaited<ReturnType<typeof searchGithubRepos>>)[] = []
  let failure: Error | undefined
  const crawler = new BasicCrawler({
    maxConcurrency: 1,
    maxRequestRetries: 0,
    requestHandlerTimeoutSecs: 4 * 60 * 60,
    requestHandler: async ({ request }) => {
      const query = request.userData.query as string
      log.info(`Searching GitHub: ${query}`)
      const summary = await searchGithubRepos(query, {
        token, seen,
        pushData: records => Actor.pushData(records),
        warning: message => log.warning(message),
      })
      summaries.push({ query, ...summary })
      await Actor.setValue(`SEARCH_SUMMARY`, summaries)
    },
    failedRequestHandler: async ({ crawler }, error) => {
      failure = error
      await crawler.autoscaledPool?.abort()
    },
  })
  await crawler.run(queries.map(query => ({
    url: `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}`,
    uniqueKey: query,
    userData: { query },
  })))
  if (failure) throw failure
})
