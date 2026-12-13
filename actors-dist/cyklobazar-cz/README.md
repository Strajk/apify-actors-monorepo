# Cyklobazar (cyklobazar.cz) scraper RSS

### Recommended usage  
* On https://www.cyklobazar.cz, set your desired filters and copy the URL, e.g.:  
  * https://www.cyklobazar.cz/vsechny-kategorie?q=canyon  
  * https://www.cyklobazar.cz/horska-kola/commencal?condition=new  
  * https://www.cyklobazar.cz/vidlice/fox?condition=used&filter%5Blist_wheel_diameter_id%5D=8  
* Save the actor configuration as a task  
* Schedule the task to run periodically, e.g. once every 6 hours  
* Add following URL to RSS reader of your choice:  
   `https://api.apify.com/v2/actor-tasks/<YOUR-USERNAME>~<YOUR-TASK-NAME>/runs/last/dataset/items?token=<YOUR-TOKEN>&format=rss`  
  
New records include numeric `price`, `priceCurrency` (CZK/EUR), and original `priceRaw`.  
Unknown or ambiguous prices remain null; explicit zero stays zero. Compare prices within the same currency.  
Historical datasets are not backfilled. Existing RSS fields remain unchanged.  
  
Example how it looks in Feedly:  
  
![Feedly](https://blog.apify.com/content/images/2022/06/bikes-rss-3.png)  
  
Read more about RSS support on Apify in [blog post](https://blog.apify.com/how-to-turn-any-website-into-an-rss-feed-a8f9f216e1b0/) by our one and only CTO Mara Trunkat

## Output example

* **title** `string` e.g. *Canyon Strive CF 2018 [3999€]*
* **price** `number`
* **priceCurrency** `string`
* **priceRaw** `string`
* **description** `string` e.g. *Amazing bike for amazing you! [@Brno #Canyon ~Pablo_Perez]*
* **link** `string` e.g. *https://www.cyklobazar.cz/inzerat/123456/*
* **guid** `string` e.g. *123456*
* **pubDate** `string` e.g. *2022-06-22T14:36:00*