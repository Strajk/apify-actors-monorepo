import logging

import scrapy
from price_parser import Price

from utils import DeduplicateProductsPipeline

logging.getLogger('scrapy').setLevel(logging.WARNING)  # This should be set from "the outside"

SHOP = 'bikero-cz'


def parse_availability(raw):
  label = ' '.join((raw or '').split())
  normalized = label.casefold()
  in_stock = None
  source = None
  # Check negations before 'skladem'; missing/unrecognized labels stay unknown.
  if any(word in normalized for word in ['není skladem', 'neni skladem', 'nejsou skladem', 'není na skladě', 'neni na sklade', 'neskladem', 'vyprodán', 'vyprodan', 'nedostup', 'není dostup', 'neni dostup']):
    in_stock = False
  elif any(word in normalized for word in ['předobjednáv', 'predobjednav', 'očekáváme', 'ocekavame', 'bude skladem', 'skladem od']):
    in_stock = False
  elif 'skladem' in normalized:
    in_stock = True
    source = 'supplier' if 'dodavatel' in normalized else 'retailer'
  return {'in_stock': in_stock, 'stock_source': source, 'availability_text': label or None}


class ShopSpider(scrapy.Spider):
  name = SHOP
  start_urls = ['https://www.bikero.cz/vyrobci-c56882/']
  # No production consumers or data: keep this standalone, with local JSONL output.
  custom_settings = {
    'ITEM_PIPELINES': {DeduplicateProductsPipeline: 1},
    'FEEDS': {'products.jsonl': {'format': 'jsonlines', 'overwrite': True}},
  }

  def __init__(self, start_url=None, *args, **kwargs):
    super().__init__(*args, **kwargs)
    if start_url:
      self.start_urls = [start_url]

  def parse(self, response: scrapy.http.Response) -> None:
    item_els = response.css('#ProductsMaster li.leaf a.name')
    for item_el in item_els:
      href = item_el.css('a::attr(href)').extract_first()
      print(f"Found category: {href}")
      yield response.follow(href, callback=self.parse_category)

  def parse_category(self, response: scrapy.http.Response) -> None:
    print(f"Parsing category: {response.url}")

    for item_el in response.css('#ProductListDefault .ProductView'):
      pid = item_el.css('::attr(data-clipboard)').extract_first()
      name = item_el.css('h2 ::text').extract_first()
      img = item_el.css('.image img::attr(data-src)').extract_first()
      price = item_el.css('.price.vat.primary.user .value').xpath('string(.)').get()
      reference_price = item_el.css('.price.vat.primary.retail .value').xpath('string(.)').get()
      url = item_el.css('h2 a::attr(href)').extract_first()
      availability = parse_availability(item_el.css('.AvailabilityView .label').xpath('string(.)').get())
      product = {
        'shop': SHOP,
        'pid': pid,
        'name': name,
        'img': img,
        'price': Price.fromstring(price).amount_float,
        # Bikero labels this 'Referenční cena', not a pre-discount price.
        # It can legitimately be lower than the current selling price.
        'reference_price': Price.fromstring(reference_price).amount_float,
        'url': response.urljoin(url),
        **availability,
        'currency': 'CZK',
      }
      print(f"Parsed product: {product}")
      yield product

    for next_page in response.css('#CompoundPagingBottom a.page:not(.active)'):
      print(f"Found pagination: {next_page.attrib['href']}")
      yield response.follow(next_page, self.parse_category)
