import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree

from scripts.check_sitemap import SITEMAP, check_sitemap


class SitemapTest(unittest.TestCase):
    def setUp(self) -> None:
        scratch = Path(".reference/tmp")
        scratch.mkdir(parents=True, exist_ok=True)
        output = TemporaryDirectory(prefix="sitemap-", dir=scratch)
        self.addCleanup(output.cleanup)
        self.output = Path(output.name)

    def write_page(self, path: str, head: str) -> None:
        page = self.output / path
        page.parent.mkdir(parents=True, exist_ok=True)
        page.write_text(
            f"<html><head>{head}</head><body></body></html>", encoding="utf-8"
        )

    def write_sitemap(self, *urls: str) -> None:
        root = ElementTree.Element(f"{SITEMAP}urlset")
        for url in urls:
            entry = ElementTree.SubElement(root, f"{SITEMAP}url")
            ElementTree.SubElement(entry, f"{SITEMAP}loc").text = url
        ElementTree.ElementTree(root).write(
            self.output / "sitemap.xml", encoding="utf-8"
        )

    def test_comparison_respects_the_base_and_noindex(self) -> None:
        home = "https://example.test/preview/"
        contact = f"{home}cs/contact/"
        self.write_page("index.html", f'<link rel="canonical" href="{home}">')
        self.write_page(
            "cs/contact/index.html", f'<link rel="canonical" href="{contact}">'
        )
        self.write_page("404.html", '<meta name="robots" content="noindex, follow">')
        self.write_sitemap(home, contact)

        self.assertEqual(check_sitemap(self.output), (2, []))

    def test_reports_missing_extra_duplicate_and_ambiguous_urls(self) -> None:
        home = "https://example.test/"
        extra = f"{home}work/"
        self.write_page("index.html", f'<link rel="canonical" href="{home}">')
        self.write_page("about/index.html", "<title>About</title>")
        self.write_sitemap(extra, extra)

        self.assertEqual(
            check_sitemap(self.output),
            (
                1,
                [
                    "Expected one canonical URL in about/index.html",
                    f"Duplicate sitemap URL: {extra}",
                    f"Missing from sitemap: {home}",
                    f"No indexable page for sitemap URL: {extra}",
                ],
            ),
        )
