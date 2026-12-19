# CSFD (csfd.cz) charts scraper

TEST (default) visits up to four chart pages and queues up to five films per page.  
FULL follows all chart pagination. Missing optional movie details are returned as null or empty lists.

## Dataset fields

* **image** `string | null` — Poster image URL.
* **url** `string` — Film page URL.
* **name** `string` — Film title.
* **year** `number | null` — Release year.
* **ratingValue** `number | null` — Aggregate rating reported by ČSFD.
* **ratingCount** `number | null` — Number of ratings.
* **duration** `number | null` — Running time in minutes.
* **directors** `array` — Director names.
* **actors** `array` — Cast names.