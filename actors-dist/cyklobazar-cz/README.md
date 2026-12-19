# Cyklobazar.cz Scraper & RSS Feed

Follow a specific bike model or watch a category for new listings. Each run collects current, unpinned offers and keeps your search filters across pages.

## Try a search

1. Open [Canyon Strive listings](https://www.cyklobazar.cz/vsechny-kategorie?q=canyon%20strive) or set your own filters on Cyklobazar.cz.
2. Copy the first results page into **Listing URLs** and click **Start**. Category and seller pages work too. The actor follows pagination automatically.
3. Open **Latest listings** to browse the 100 newest offers. Click a title to see the original listing. **Results** keeps the full dataset, including descriptions and the original price text. Overlapping searches return each listing once.

For example, a listing showing `3 999 €` produces `price` of `3999` and `priceCurrency` of `EUR`. Prices are never converted. An ambiguous price such as `dohodou` stays in `priceRaw` with a null amount and currency. An explicit zero remains zero.

## Subscribe via RSS

**RSS feed** is a snapshot of the 100 newest offers. For automatic updates, save the search as an Apify task, schedule it and run it once. In your RSS reader, add the following URL with your task ID and a token scoped to read the results. A failed crawl leaves the previous successful feed in place.

`https://api.apify.com/v2/actor-tasks/TASK_ID/runs/last/key-value-store/records/feed.xml?status=SUCCEEDED&token=TOKEN`

Keep the feed URL private. Anyone with the URL can use its token. Only give it to a reader you trust.

Existing subscriptions using `dataset/items?status=SUCCEEDED&format=rss` still work and include every result. Both feeds use stable listing IDs. Dates are stored in UTC and displayed in Prague time in **Latest listings**. When the creation time is missing, the actor uses midnight in Prague on the image upload date.

## Dataset fields

* **listing** `string` — Listing name without the price. (e.g. `Canyon Strive CF 2018`)
* **title** `string` — RSS title with the advertised price in brackets when available. (e.g. `Canyon Strive CF 2018 [3999€]`)
* **price** `number | null` — Numeric asking price, or null if the amount is missing or ambiguous. (e.g. `3999`)
* **priceCurrency** `string | null` — CZK or EUR, or null when the currency is unknown. (e.g. `EUR`)
* **priceRaw** `string` — Price as shown on the listing, including the currency when present. (e.g. `3 999 €`)
* **description** `string` — Listing description followed by any available location, brand and seller tags. (e.g. `Carbon frame, size M [@Brno #Canyon]`)
* **link** `string` — Absolute URL of the listing. (e.g. `https://www.cyklobazar.cz/inzerat/123456/`)
* **guid** `string` — Stable listing ID used to deduplicate RSS entries. (e.g. `123456`)
* **pubDate** `string` — ISO timestamp of the listing, falling back to the image upload date. (e.g. `2022-06-22T14:36:00.000Z`)