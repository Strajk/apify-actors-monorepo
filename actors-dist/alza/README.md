# Alza (alza.cz/sk) scraper

Uses the mobile API because website listings reject HTTP crawlers even with residential proxies.  
Inspired by https://github.com/topmonks/hlidac-shopu/pull/3688.  
Supports CZ and SK. TEST and SINGLE default to microphones; FULL discovers the category tree.  
startUrls accepts category URLs; categoryIds accepts numeric category IDs. Either overrides discovery.  
Prices are per piece, including public discount codes; variant groups use the selected variant's price.  
maxRequestsPerCrawl can intentionally truncate a verification run. Proxy configuration is optional.

## Dataset fields

* **pid** `string` — Product ID as displayed by the shop.
* **name** `string` — Product name.
* **url** `string` — Product page URL.
* **img** `string | null` — Product image URL.
* **inStock** `boolean | null` — Whether the listing indicates stock, or null if availability is missing.
* **currentPrice** `number` — Displayed price after any lower public coupon price is applied.
* **originalPrice** `number | null` — Higher comparison price, or null if no discount is shown.
* **currency** `string` — Currency code for both prices.