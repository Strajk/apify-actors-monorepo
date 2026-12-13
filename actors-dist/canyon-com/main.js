import { Actor } from "apify";
import { log } from "crawlee";
import { createCanyonCrawler, validateCanyonInput } from "./_utils/canyon.js";
var MODE = /*#__PURE__*/ function(MODE) {
    MODE["FULL"] = "FULL";
    MODE["TEST_LIST"] = "TEST_LIST";
    MODE["TEST_ITEM"] = "TEST_ITEM";
    return MODE;
}(MODE || {});
void Actor.main(async ()=>{
    const input = validateCanyonInput(await Actor.getInput() ?? {});
    if (input.debug) log.setLevel(log.LEVELS.DEBUG);
    // No users or production data: use a clean dataset-only actor, without legacy DB init.
    const { run, summary } = createCanyonCrawler(input, {
        pushData: (item)=>Actor.pushData(item)
    });
    try {
        await run();
    } finally{
        await Actor.setValue(`CRAWL_SUMMARY`, summary);
    }
});
