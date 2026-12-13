import { Actor } from "apify";
import { BasicCrawler, log } from "crawlee";
import { searchGithubRepos, validateInput } from "./_utils/github-search.js";
void Actor.main(async ()=>{
    const { queries, token, debug } = validateInput(await Actor.getInput() ?? {});
    if (debug) log.setLevel(log.LEVELS.DEBUG);
    if (!token) log.warning(`Anonymous GitHub searches have low rate limits. Supply a token for larger searches.`);
    const seen = new Set();
    const summaries = [];
    let failure;
    const crawler = new BasicCrawler({
        maxConcurrency: 1,
        maxRequestRetries: 0,
        requestHandlerTimeoutSecs: 4 * 60 * 60,
        requestHandler: async ({ request })=>{
            const query = request.userData.query;
            log.info(`Searching GitHub: ${query}`);
            const summary = await searchGithubRepos(query, {
                token,
                seen,
                pushData: (records)=>Actor.pushData(records),
                warning: (message)=>log.warning(message)
            });
            summaries.push({
                query,
                ...summary
            });
            await Actor.setValue(`SEARCH_SUMMARY`, summaries);
        },
        failedRequestHandler: async ({ crawler }, error)=>{
            failure = error;
            await crawler.autoscaledPool?.abort();
        }
    });
    await crawler.run(queries.map((query)=>({
            url: `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}`,
            uniqueKey: query,
            userData: {
                query
            }
        })));
    if (failure) throw failure;
});
