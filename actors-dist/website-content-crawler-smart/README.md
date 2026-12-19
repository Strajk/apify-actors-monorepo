# Smart website content crawler

Provide urls as an array of HTTP(S) page URLs. maxDepth defaults to 1; use 0 to scrape only the supplied pages.  
maxRequests defaults to 50. Links stay on the supplied origins; tracking parameters, fragments and common binary assets are ignored.  
Article extraction uses @extractus/article-extractor on already downloaded HTML. Non-article pages fall back to main/body text without navigation and scripts.  
Canonical pages are deduplicated. Output includes title, plain text, description, author, published date, image and extraction method.  
Robots.txt is respected. CRAWL_SUMMARY reports saved pages, extraction methods and incomplete runs caused by limits or skipped pages.  
Request or extraction failures fail the run. JavaScript-only pages are not silently presented as extracted content.  
No browser rendering, database writes, or legacy runtime configuration is used.

## Dataset fields

* **url** `string` — Fetched page URL.
* **canonicalUrl** `string` — Same-origin canonical URL used for deduplication.
* **title** `string` — Article or page title.
* **text** `string` — Extracted plain text.
* **description** `string | null` — Article summary or page description.
* **author** `string | null` — Article author.
* **published** `string | null` — Publication date reported by the page.
* **image** `string | null` — Article or social preview image.
* **method** `string` — Whether text came from article extraction or the page fallback.