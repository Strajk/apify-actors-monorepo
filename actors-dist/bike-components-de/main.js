import { Actor } from "apify";
import { PlaywrightCrawler, MemoryStorage, RequestQueue } from "crawlee";
import { firefox } from "playwright";
import { init, parsePrice, save } from "./_utils/common.js";
var Mode = /*#__PURE__*/ function(Mode) {
    Mode["TEST"] = "TEST";
    Mode["FULL"] = "FULL";
    return Mode;
}(Mode || {});
const origin = `https://www.bike-components.com`;
const directory = `${origin}/en-eu/c/brands-965`;
const sample = `${origin}/en-eu/c/brands/100-1204`;
function productsOnPage($) {
    if ($(`[data-testid="product-list-empty-state"]`).length) return [];
    // JSON-LD separates the offer price from unit prices and handles ranges.
    const cards = $(`article[data-testid="product-item"]`);
    for (const script of $(`script[type="application/ld+json"]`).toArray()){
        const graph = JSON.parse($(script).text())[`@graph`];
        const list = graph?.find((node)=>node.mainEntity?.[`@type`] === `ItemList`)?.mainEntity;
        if (!list) continue;
        if (!cards.length || list.itemListElement.length !== cards.length) throw new Error(`Incomplete product list`);
        return list.itemListElement.map(({ item })=>{
            const url = new URL(item.url, origin);
            const pid = url.searchParams.get(`productId`);
            const offer = item.offers;
            if (url.origin !== origin || !pid || !/^\d+$/.test(pid) || !item.name || !offer?.priceCurrency) {
                throw new Error(`Invalid bike-components product`);
            }
            const card = $(`#product-${pid}`);
            if (!card.length) throw new Error(`Missing product card for ${pid}`);
            const previous = card.find(`[data-testid="product-card-lowest-prior-price"] .line-through`).text();
            const price = offer.price ?? offer.lowPrice;
            const availability = offer.availability?.split(`/`).pop();
            return {
                pid,
                name: item.name,
                url: url.href,
                img: item.image?.contentUrl ?? item.image?.url ?? null,
                inStock: availability === `InStock` ? true : availability === `OutOfStock` ? false : null,
                currentPrice: price == null || price === `` ? null : Number(price),
                originalPrice: previous ? parsePrice(previous).amount : null,
                currency: offer.priceCurrency
            };
        });
    }
    throw new Error(`Missing bike-components product list`);
}
void Actor.main(async ()=>{
    const { mode = "TEST", APIFY_USE_MEMORY_REQUEST_QUEUE, APIFY_DONT_STORE_IN_DATASET, PG_CONNECTION_STRING_NORMALIZED, PG_DATA_TABLE, PG_DATA_PRICE_TABLE } = await Actor.getInput() ?? {};
    if (mode !== "TEST" && mode !== "FULL") throw new Error(`Expected TEST or FULL mode`);
    if (PG_CONNECTION_STRING_NORMALIZED) {
        if (!PG_DATA_TABLE || !PG_DATA_PRICE_TABLE) throw new Error(`Provide both PostgreSQL table names`);
        // Only pass database options to the shared helper. The dataset is written once per page below.
        await init({
            actorNameOverride: `bike-components-de`
        }, {
            PG_CONNECTION_STRING_NORMALIZED,
            PG_DATA_TABLE,
            PG_DATA_PRICE_TABLE,
            APIFY_DONT_STORE_IN_DATASET: true
        });
    }
    const requestQueue = APIFY_USE_MEMORY_REQUEST_QUEUE ? await RequestQueue.open(null, {
        storageClient: new MemoryStorage({
            persistStorage: false
        })
    }) : undefined;
    const crawler = new PlaywrightCrawler({
        requestQueue,
        launchContext: {
            launcher: firefox
        },
        maxConcurrency: 2,
        maxRequestsPerMinute: 60,
        preNavigationHooks: [
            async ({ page }, options)=>{
                options.waitUntil = `domcontentloaded`;
                await page.route(`**/*`, (route)=>{
                    const type = route.request().resourceType();
                    return [
                        `image`,
                        `font`,
                        `media`
                    ].includes(type) ? route.abort() : route.continue();
                });
            }
        ],
        async requestHandler ({ request, parseWithCheerio, crawler, response }) {
            if (response && response.status() >= 400) throw new Error(`Catalog returned HTTP ${response.status()}`);
            const $ = await parseWithCheerio();
            if (request.url === directory) {
                const brands = new Set();
                for (const link of $(`main a[href^="/en-eu/c/brands/"]`).toArray()){
                    const href = $(link).attr(`href`);
                    if (href) brands.add(new URL(href, origin).href);
                }
                if (!brands.size) throw new Error(`Empty bike-components brand directory`);
                await crawler.addRequests([
                    ...brands
                ]);
                return;
            }
            const rows = productsOnPage($);
            if (!rows.length) return;
            const url = new URL(request.url);
            const page = Number(url.searchParams.get(`page`) ?? 1);
            if (!$(`[data-testid="paginationButton-${page}"][aria-current="page"]`).length && page > 1) {
                throw new Error(`Expected page ${page} for ${url.pathname}`);
            }
            if (PG_CONNECTION_STRING_NORMALIZED) await save(rows);
            if (!APIFY_DONT_STORE_IN_DATASET) await Actor.pushData(rows);
            if ($(`[data-testid="paginationButton-nextPage"]:not([disabled])`).length) {
                url.searchParams.set(`page`, String(page + 1));
                await crawler.addRequests([
                    url.href
                ]);
            }
        }
    });
    const { requestsFailed } = await crawler.run([
        mode === "FULL" ? directory : sample
    ]);
    if (requestsFailed) throw new Error(`${requestsFailed} catalog requests failed`);
});
