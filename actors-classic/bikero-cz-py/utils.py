"""Small, local Scrapy pipelines; importing this module never opens a database."""

from scrapy.exceptions import DropItem


class DeduplicateProductsPipeline:
    """Deduplicate a crawl by shop and product ID, without global mutable state."""

    def __init__(self) -> None:
        self.seen: set[tuple[str, str]] = set()

    def process_item(self, item, spider):
        shop = item.get('shop')
        pid = item.get('pid')
        if not shop or not pid:
            raise DropItem('Product must have a shop and pid')
        key = (str(shop), str(pid))
        if key in self.seen:
            raise DropItem(f'Duplicate product: {shop}/{pid}')
        self.seen.add(key)
        return item
