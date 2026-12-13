import { Actor } from "apify";
import { log } from "crawlee";
import { createSmartCrawler, validateSmartInput } from "./_utils/smart-content.js";
void Actor.main(async ()=>{
    const input = validateSmartInput(await Actor.getInput() ?? {});
    if (input.debug) log.setLevel(log.LEVELS.DEBUG);
    // No production consumers: keep this dataset-only, without legacy persistence paths.
    const { run, summary } = createSmartCrawler(input, {
        pushData: (record)=>Actor.pushData(record)
    });
    try {
        await run();
    } finally{
        await Actor.setValue(`CRAWL_SUMMARY`, summary);
    }
});
