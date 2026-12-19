# CSFD (csfd.cz) charts scraper

TEST (default) visits up to four chart pages and queues up to five films per page.  
FULL follows all chart pagination. Missing optional movie details are returned as null or empty lists.

## Output example

* **image** `string`
* **url** `string`
* **name** `string`
* **year** `number`
* **ratingValue** `number`
* **ratingCount** `number`
* **duration** `number`
* **directors** `TsArrayType`
* **actors** `TsArrayType`