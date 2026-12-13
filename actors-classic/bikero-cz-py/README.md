# Bikero.cz Scrapy scraper

Standalone Python scraper. No PostgreSQL credentials or monitoring account is required.
There are no production consumers or data dependencies, so output is deliberately simple:
one JSONL record per unique `(shop, pid)` in each crawl. The local pipeline returns items
to Scrapy's feed exporter instead of buffering them for a database.

## Run from the repository root

```sh
uv run --python 3.11 --with 'scrapy>=2.19,<3' --with 'price-parser>=0.3.4,<0.4' \
  scrapy runspider actors-classic/bikero-cz-py/main.py -O /tmp/bikero-products.jsonl
```

Without `-O`, the scraper writes `products.jsonl` in the current working directory.
For a different category index, pass `-a start_url=https://www.bikero.cz/vyrobci-c56882/`.
Relative links resolve against the response URL. Duplicate products and products missing
an identity are dropped; other parse errors remain visible in Scrapy logs.

## Offline tests

```sh
uv run --python 3.11 --with 'scrapy>=2.19,<3' --with 'price-parser>=0.3.4,<0.4' \
  python -m unittest discover -s actors-classic/bikero-cz-py -p 'test_*.py' -v
```

The tests use HTML fixtures and a localhost HTTP server, not Bikero or a database.
The website selectors are still experimental; a full live crawl has not been verified.

## Price and availability fields

- `price`: current selling price (`Aktuální cena`) in CZK.
- `reference_price`: the site's reference price (`Referenční cena`), not an original
  pre-discount price. It may be below, equal to, or above `price`; do not use it as a
  discount baseline. Missing prices are null.
- `in_stock`: true for explicit retailer or supplier stock, false for explicit
  unavailable/preorder labels, and null when stock is missing or unrecognized.
- `stock_source`: `retailer`, `supplier`, or null. Supplier stock is not necessarily
  ready for immediate dispatch from Bikero.
- `availability_text`: the original whitespace-normalized label for inspection.

This intentionally replaces the misleading `price_orig` field; there are no production
consumers or data dependencies requiring a compatibility alias.
