# Alza (alza.cz/sk) scraper

Uses the mobile API because website listings reject HTTP crawlers even with residential proxies.  
Inspired by https://github.com/topmonks/hlidac-shopu/pull/3688.  
Supports CZ and SK. TEST and SINGLE default to microphones; FULL discovers the category tree.  
startUrls accepts category URLs; categoryIds accepts numeric category IDs. Either overrides discovery.  
Prices are per piece, including public discount codes; variant groups use the selected variant's price.  
maxRequestsPerCrawl can intentionally truncate a verification run. Proxy configuration is optional.

## Output example

* **pid** `string`
* **name** `string`
* **url** `string`
* **img** `string`
* **inStock** `boolean`
* **currentPrice** `number`
* **originalPrice** `number`
* **currency** `string`