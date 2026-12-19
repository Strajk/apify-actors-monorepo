# Bike Components (bike-components.de) scraper

Compare offers from [bike-components](https://www.bike-components.com/en-eu/). The shop now redirects bike-components.de to bike-components.com.

## Run the scraper

1. Start with **TEST** to collect all pages for [100%](https://www.bike-components.com/en-eu/c/brands/100-1204).
2. Open **Output** to compare prices and follow product links. Choose **All fields** to see the shop's product IDs.
3. Use **FULL** to follow the [brand directory](https://www.bike-components.com/en-eu/c/brands-965). This can involve thousands of pages.

The scraper uses Firefox to load catalog pages. For a full crawl, allow enough runtime for the entire directory. The run fails if a page still fails after retries, so check the run status before treating the dataset as complete.

Each row represents a product card. Different colors may share a product path but have distinct `productId` values. Use `pid` to identify them. The scraper reads the listings without opening individual product pages.

**Current price** is the lowest advertised offer, excluding shipping. **Original price** is the crossed-out 30-day comparison price when displayed. Missing prices and unknown availability are null.

Results go to the run's default dataset. To also save to PostgreSQL, supply the connection string and both existing table names in Advanced settings. Disable dataset storage only when using an external destination.

## Dataset fields

* **pid** `string` — Shop product ID from the listing URL. (e.g. `96763`)
* **name** `string` — Product name including the brand. (e.g. `100% Aerocraft Photochromic Sports Glasses`)
* **url** `string` — Product page with the listed variant selected. (e.g. `https://www.bike-components.com/en-eu/p/aerocraft-photochromic-sports-glasses-93522?productId=96763`)
* **img** `string | null` — Primary product image, when available. (e.g. `https://bc-live.cdn.scayle.cloud/images/176a5945410004b364562d60fdf04609.jpg?width=600&height=600`)
* **inStock** `boolean | null` — Whether the listing is in stock, or null if unknown. (e.g. `true`)
* **currentPrice** `number | null` — Current price or the lowest price across options. (e.g. `149.99`)
* **originalPrice** `number | null` — Crossed-out 30-day comparison price, when shown. (e.g. `159.99`)
* **currency** `string` — Currency of the advertised offer. (e.g. `EUR`)