import { Actor } from "apify";
import { BasicCrawler, log } from "crawlee";
import { initialRequests, processRequest, validateInput } from "./_utils/99spokes.js";
void Actor.main(async ()=>{
    const input = validateInput(await Actor.getInput() ?? {});
    if (input.debug) log.setLevel(log.LEVELS.DEBUG);
    const requestQueue = await Actor.openRequestQueue();
    for (const request of initialRequests(input))await requestQueue.addRequest(request);
    let failure;
    const crawler = new BasicCrawler({
        requestQueue,
        maxConcurrency: 1,
        // Do not retry credentials or replay partially saved pages on failure.
        maxRequestRetries: 0,
        requestHandler: async ({ request, crawler })=>{
            try {
                await processRequest(request.url, {
                    token: input.token,
                    pushData: (items)=>Actor.pushData(items),
                    addRequest: (request)=>requestQueue.addRequest(request)
                });
            } catch (error) {
                failure = error;
                await crawler.autoscaledPool?.abort();
                throw error;
            }
        }
    });
    await crawler.run();
    if (failure) throw failure;
    log.info(`99 Spokes export finished.`);
});
