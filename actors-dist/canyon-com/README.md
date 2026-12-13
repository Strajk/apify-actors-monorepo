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

## Output example

* **pid** `string`
* **name** `string`
* **family** `string`
* **url** `string`
* **img** `string`
* **currentPrice** `number`
* **originalPrice** `number`
* **currency** `string`
* **inStock** `boolean`
* **components** `TsArrayType`