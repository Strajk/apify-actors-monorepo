# Bike24 (bike24.de) scraper

Scrapes products titles, prices, images and availability. Does NOT scrape product details.

## Dataset fields

* **pid** `string` — Product ID as displayed by the shop. (e.g. `16678`)
* **name** `string` — Product name. (e.g. `100% R-Core DH Short`)
* **url** `string` — Product page URL. (e.g. `https://www.bike24.com/p2371667.html`)
* **img** `string` (optional) — Product image URL. (e.g. `https://images.bike24.net/i/bike24/products/2371/2371667_1.jpg`)
* **inStock** `boolean` — Whether the product is available to order. (e.g. `true`)
* **currentPrice** `number` — Current price including tax. (e.g. `19.95`)
* **originalPrice** `number` — Previous price including tax, or the current price if no discount is shown. (e.g. `39.95`)
* **currency** `string` — Currency code for both prices. (e.g. `EUR`)