import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from scrapy.exceptions import DropItem
from scrapy.http import HtmlResponse

from main import ShopSpider, parse_availability
from utils import DeduplicateProductsPipeline


def product(pid, name):
    return f'''<div class="ProductView" data-clipboard="{pid}">
      <h2><a href="/product/{pid}">{name}</a></h2>
      <div class="image"><img data-src="/image.jpg"></div>
      <div class="price vat primary user"><span class="value">1 234 Kč</span></div>
      <div class="price vat primary retail"><span class="value">1 500 Kč</span></div>
      <div class="AvailabilityView"><span class="label">Skladem</span></div>
    </div>'''


class PipelineTests(unittest.TestCase):
    def test_returns_items_and_drops_duplicates(self):
        pipeline = DeduplicateProductsPipeline()
        item = {'shop': 'bikero-cz', 'pid': '123'}
        self.assertIs(pipeline.process_item(item, None), item)
        with self.assertRaises(DropItem):
            pipeline.process_item(dict(item), None)
        pipeline.process_item({'shop': 'another-shop', 'pid': '123'}, None)

    def test_state_is_per_crawl_and_identity_is_required(self):
        for item in [{}, {'shop': 'bikero-cz'}, {'pid': '123'}]:
            with self.assertRaises(DropItem):
                DeduplicateProductsPipeline().process_item(item, None)
        item = {'shop': 'bikero-cz', 'pid': '123'}
        DeduplicateProductsPipeline().process_item(item, None)
        DeduplicateProductsPipeline().process_item(item, None)


class SpiderTests(unittest.TestCase):
    def test_product_parsing_and_relative_links(self):
        response = HtmlResponse(
            url='https://www.bikero.cz/category/',
            body=f'<div id="ProductListDefault">{product("123", "Test bike")}</div>'.encode(),
            encoding='utf8',
        )
        item = list(ShopSpider().parse_category(response))[0]
        self.assertEqual(item['pid'], '123')
        self.assertEqual(item['name'], 'Test bike')
        self.assertEqual(item['price'], 1234.0)
        self.assertEqual(item['reference_price'], 1500.0)
        self.assertEqual(item['url'], 'https://www.bikero.cz/product/123')
        self.assertTrue(item['in_stock'])
        self.assertEqual(item['stock_source'], 'retailer')

    def test_live_reference_price_and_supplier_stock_fixture(self):
        response = HtmlResponse(
            url='https://www.bikero.cz/zdrava-lahev-c57005/',
            body=Path(__file__).with_name('fixtures').joinpath('supplier-stock.html').read_bytes(),
            encoding='utf8',
        )
        items = list(ShopSpider().parse_category(response))
        self.assertEqual(len(items), 2)
        self.assertEqual(items[1]['price'], 339.0)
        self.assertEqual(items[1]['reference_price'], 299.0)
        self.assertNotIn('price_orig', items[1])
        self.assertTrue(items[1]['in_stock'])
        self.assertEqual(items[1]['stock_source'], 'supplier')
        self.assertEqual(items[1]['availability_text'], 'Skladem u dodavatele')

    def test_absent_price_and_stock_are_unknown(self):
        response = HtmlResponse(
            url='https://www.bikero.cz/category/',
            body=b'<div id="ProductListDefault"><div class="ProductView" data-clipboard="123"><h2><a href="/product/123">Bike</a></h2></div></div>',
            encoding='utf8',
        )
        item = list(ShopSpider().parse_category(response))[0]
        self.assertIsNone(item['price'])
        self.assertIsNone(item['reference_price'])
        self.assertIsNone(item['in_stock'])

    def test_stock_labels_distinguish_retailer_supplier_unavailable_and_unknown(self):
        for label, expected, source in [
            ('Skladem', True, 'retailer'),
            ('  Skladem   v e-shopu > 5 ks ', True, 'retailer'),
            ('SKLADEM U DODAVATELE', True, 'supplier'),
            ('Není skladem', False, None),
            ('Nejsou skladem', False, None),
            ('Bude skladem za 10 dní', False, None),
            ('Předobjednávka, skladem od prosince', False, None),
            ('Není skladem u dodavatele', False, None),
            ('Vyprodáno', False, None),
            ('Předobjednávka', False, None),
            ('Očekáváme', False, None),
            ('Na dotaz', None, None),
            ('Na objednávku', None, None),
            ('', None, None),
            (None, None, None),
        ]:
            with self.subTest(label=label):
                result = parse_availability(label)
                self.assertIs(result['in_stock'], expected)
                self.assertEqual(result['stock_source'], source)

    def test_runspider_exports_unique_jsonl_without_database_or_monitoring(self):
        paths = []

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                paths.append(self.path)
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.end_headers()
                if self.path == '/':
                    html = '<div id="ProductsMaster"><li class="leaf"><a class="name" href="/category">Category</a></li></div>'
                elif self.path == '/category':
                    html = f'<div id="ProductListDefault">{product("1", "First bike")}{product("1", "Duplicate")}</div><div id="CompoundPagingBottom"><a class="page" href="/page2">2</a></div>'
                elif self.path == '/page2':
                    html = f'<div id="ProductListDefault">{product("2", "Second bike")}</div>'
                else:
                    html = ''
                self.wfile.write(html.encode())

            def log_message(self, *args):
                pass

        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with tempfile.TemporaryDirectory() as directory:
                output = Path(directory) / 'products.jsonl'
                run = subprocess.run(
                    [sys.executable, '-m', 'scrapy', 'runspider',
                     str(Path(__file__).with_name('main.py').resolve()),
                     '-a', f'start_url=http://127.0.0.1:{server.server_port}/',
                     '-O', str(output), '-s', 'LOG_LEVEL=WARNING'],
                    cwd=directory,
                    env={'PATH': os.environ['PATH'], 'HOME': os.environ['HOME'], 'PYTHONDONTWRITEBYTECODE': '1'},
                    capture_output=True, text=True, timeout=30,
                )
                self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
                records = [json.loads(line) for line in output.read_text().splitlines()]
                self.assertEqual([record['pid'] for record in records], ['1', '2'])
                self.assertTrue(all(record['url'].startswith(f'http://127.0.0.1:{server.server_port}/product/') for record in records))
                self.assertEqual(set(paths), {'/', '/category', '/page2'})
                self.assertNotIn('ERROR', run.stderr)
        finally:
            server.shutdown()
            server.server_close()
            thread.join()


if __name__ == '__main__':
    unittest.main()
