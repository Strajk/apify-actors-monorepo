# Smart website content crawler

Provide urls as an array of HTTP(S) page URLs. maxDepth defaults to 1; use 0 to scrape only the supplied pages.  
maxRequests defaults to 50. Links stay on the supplied origins; tracking parameters, fragments and common binary assets are ignored.  
Article extraction uses @extractus/article-extractor on already downloaded HTML. Non-article pages fall back to main/body text without navigation and scripts.  
Canonical pages are deduplicated. Output includes title, plain text, description, author, published date, image and extraction method.  
Robots.txt is respected. CRAWL_SUMMARY reports saved pages, extraction methods and incomplete runs caused by limits or skipped pages.  
Request or extraction failures fail the run. JavaScript-only pages are not silently presented as extracted content.  
No browser rendering, database writes, or legacy runtime configuration is used.

## Output example

* **url** `string`
* **canonicalUrl** `string`
* **title** `string`
* **text** `string`
* **description** `string`
* **author** `string`
* **published** `string`
* **image** `string`
* **method** `string`