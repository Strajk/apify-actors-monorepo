# Canyon bicycle and component scraper

FULL discovers bike categories from the locale homepage and follows listing pagination.  
TEST_LIST crawls supplied category URLs (defaults to the locale's gravel-bikes category).  
TEST_ITEM requires product URLs and only scrapes those products.  
baseUrl defaults to https://www.canyon.com/en-cz/. URLs must stay in that locale.  
Outputs one record per product ID, including raw component labels, values and details.  
Unknown component labels and distinct front/rear parts are preserved rather than overwritten.  
inStock means at least one variant is currently in stock. Unknown price or stock is null.  
maxRequests defaults to 1000. CRAWL_SUMMARY flags request-limit or repeated-page truncation and missing components.  
Data is saved only to the Apify dataset; no database or legacy runtime configuration is used.

## Dataset fields

* **pid** `string` — Product ID as displayed by the shop.
* **name** `string` — Product name.
* **family** `string` — First word of the product name.
* **url** `string` — Product page URL.
* **img** `string | null` — Product image URL.
* **currentPrice** `number | null` — Displayed sale price, falling back to the lowest offer.
* **originalPrice** `number | null` — Original price before discounts, when available.
* **currency** `string | null` — Currency code for both prices.
* **inStock** `boolean | null` — Whether any offer is in stock, or null if availability is unknown.
* **components** `array` — Component labels, values and detail lines in page order.