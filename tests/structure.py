"""Check static entry points and local dependencies without installing a browser."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
import unittest

ROOT = Path(__file__).resolve().parents[1]
MODULES = {p.name for p in (ROOT / 'modules').iterdir() if p.is_dir()}


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.files = []
        self.module = None
        self.feed(path.read_text(encoding='utf-8'))

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == 'body':
            self.module = values.get('data-module')
        if tag in ('script', 'img', 'link'):
            url = values.get('href' if tag == 'link' else 'src')
            if url:
                self.files.append(urlsplit(url).path)


class StructureTest(unittest.TestCase):
    def test_entry_points(self):
        self.assertEqual({p.stem for p in ROOT.glob('*.html')}, MODULES | {'index'})
        used = set()
        for path in ROOT.glob('*.html'):
            page = Page(path)
            module = None if path.stem == 'index' else path.stem
            self.assertEqual(page.module, module)
            scripts = [name for name in page.files if name.endswith('.js')]
            self.assertEqual(len(scripts), len(set(scripts)), path.name)
            for name in page.files:
                with self.subTest(page=path.name, file=name):
                    self.assertTrue((ROOT / name).is_file())
                    if name.startswith('modules/'):
                        self.assertEqual(Path(name).parts[1], module)
                    if module:
                        self.assertFalse(name.startswith('app/'))
                used.add(name)
        for directory in ('app', 'modules', 'shared', 'assets'):
            for path in (ROOT / directory).rglob('*'):
                if path.suffix in {'.js', '.css', '.png', '.webp'}:
                    self.assertIn(path.relative_to(ROOT).as_posix(), used)


if __name__ == '__main__':
    unittest.main()
