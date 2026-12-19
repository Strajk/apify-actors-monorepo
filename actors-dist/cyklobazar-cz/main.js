import { Actor } from "apify";
import { CheerioCrawler } from "crawlee";
const BASE_URL = `https://www.cyklobazar.cz`;
Actor.main(async ()=>{
    const input = await Actor.getInput();
    const { urls = [
        {
            url: `https://www.cyklobazar.cz/vsechny-kategorie?q=canyon%20strive`
        }
    ] } = input ?? {};
    /* Validate input before opening storage or making requests. */ if (!Array.isArray(urls) || urls.length === 0) throw new Error(`Provide at least one URL`);
    for (const entry of urls){
        let url;
        try {
            url = new URL(entry?.url);
        } catch  {
            throw new Error(`Invalid URL: ${entry?.url}`);
        }
        if (url.origin !== BASE_URL || url.username || url.password) {
            throw new Error(`URL must use ${BASE_URL}: ${entry.url}`);
        }
        if (url.searchParams.has(`vp-page`)) {
            throw new Error(`Use the first page without the vp-page parameter: ${entry.url}`);
        }
    }
    /* Enqueue initial */ const requestQueue = await Actor.openRequestQueue();
    for (const { url } of urls){
        await requestQueue.addRequest({
            url
        });
    }
    const crawler = new CheerioCrawler({
        requestQueue,
        async requestHandler ({ request, $ }) {
            /* If on first page, handle pagination */ if (!request.url.includes(`vp-page=`)) {
                // strict class match to avoid `.paginator__item .paginator__item--next`
                const totalPages = parseInt($(`[class=paginator__item]`).last().find(`.cb-btn`).text());
                for(let i = 2; i <= totalPages; i++){
                    const Url = new URL(request.url);
                    Url.searchParams.set(`vp-page`, i.toString());
                    const url = Url.toString();
                    await requestQueue.addRequest({
                        url
                    });
                }
            }
            /* Scrape items */ const records = [];
            $(`.layout__main .cb-offer-list .cb-offer`).each((i, el)=>{
                // if cb-offer--is-pinned, skip
                if ($(el).hasClass(`cb-offer--is-pinned`)) {
                    return;
                }
                const urlRel = $(el).attr(`href`);
                const id = urlRel?.match(/^\/inzerat\/([^/]+)(?:\/|$)/)?.[1];
                if (!id) return;
                const title = $(el).find(`h4`).text()?.trim();
                const dateRaw = $(el).find(`.cb-time-ago`).attr(`title`) // Vytvořeno 31. 5. 2022, 14:36
                ?.trim()?.replace(`Vytvořeno `, ``);
                let date = dateFromString(dateRaw);
                // Profile cards omit the creation time; retain the upload-date fallback.
                if (!date) {
                    const imgSrc = $(el).find(`.cb-offer__photo img`).attr(`src`);
                    const match = imgSrc?.match(/\/uploads\/items\/(\d+)\/(\d+)\/(\d+)\//);
                    if (match) {
                        const [, year, month, day] = match;
                        date = dateFromString(`${day}. ${month}. ${year}, 00:00`);
                    }
                }
                if (!date) return console.log(`Skipping listing without a valid date`, {
                    title,
                    urlRel
                });
                const desc = $(el).find(`.cb-offer__desc`).text();
                const priceRaw = $(el).find(`.cb-offer__price`).text().trim();
                const price = priceRaw.replace(/\s/g, ``);
                const location = $(el).find(`.cb-offer__tag-location, .cb-offer__vertical-location`).text()?.trim();
                const brand = $(el).find(`.cb-offer__tag-brand`).text()?.trim();
                const user = $(el).find(`.cb-offer__tag-user`).text()?.trim() || request.url.match(/\/u\/\w+\/([\w-]+)/)?.[1] || ``;
                records.push({
                    title: `${title} [${price}]`,
                    description: `${desc} [@${location} #${brand} ~${user}]`,
                    link: `${BASE_URL}${urlRel}`,
                    guid: id,
                    pubDate: date.toISOString(),
                    ...priceFields(priceRaw)
                });
            });
            // Await persistence so the handler cannot finish before its RSS records are saved.
            if (records.length) await Actor.pushData(records);
        }
    });
    await crawler.run();
});
// The website uses Czech local time; actor containers commonly run in UTC.
function dateFromString(dateString) {
    const match = dateString?.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}),\s*(\d{1,2}):(\d{2})$/);
    if (!match) return null;
    const [, day, month, year, hour, minute] = match.map(Number);
    const target = Date.UTC(year, month - 1, day, hour, minute);
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
    if (new Date(target).getUTCDate() !== day) return null;
    const formatter = new Intl.DateTimeFormat(`en-GB`, {
        timeZone: `Europe/Prague`,
        year: `numeric`,
        month: `2-digit`,
        day: `2-digit`,
        hour: `2-digit`,
        minute: `2-digit`,
        hourCycle: `h23`
    });
    let timestamp = target;
    for(let i = 0; i < 3; i++){
        const parts = Object.fromEntries(formatter.formatToParts(timestamp).map((p)=>[
                p.type,
                p.value
            ]));
        const local = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
        if (local === target) return new Date(timestamp);
        timestamp += target - local;
    }
    return null;
}
// Keep a numeric field because users need price filtering, not text matching.
// Reject ambiguous prices rather than silently turning them into cheap listings.
function priceFields(raw) {
    const priceRaw = typeof raw === `string` ? raw.trim() : ``;
    const normalized = priceRaw.replace(/[\u00a0\u202f]/g, ` `);
    const match = normalized.match(/^(\d+|\d{1,3}(?: \d{3})+)(?:[,.](\d{1,2}))?\s*(Kč|CZK|€|EUR)$/i);
    if (!match) return {
        price: null,
        priceCurrency: null,
        priceRaw
    };
    const amount = Number(match[1].replace(/ /g, ``) + (match[2] ? `.` + match[2] : ``));
    if (!Number.isFinite(amount) || amount > Number.MAX_SAFE_INTEGER) {
        return {
            price: null,
            priceCurrency: null,
            priceRaw
        };
    }
    return {
        price: amount,
        priceCurrency: /^(Kč|CZK)$/i.test(match[3]) ? `CZK` : `EUR`,
        priceRaw
    };
}
