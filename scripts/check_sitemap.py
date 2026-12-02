"""Verify that the generated sitemap covers the indexable Astro output."""

import argparse
import sys
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree

SITEMAP = "{http://www.sitemaps.org/schemas/sitemap/0.9}"


class PageMetadata(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.canonicals: list[str] = []
        self.noindex = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        if tag == "link" and "canonical" in (values.get("rel") or "").lower().split():
            self.canonicals.append((values.get("href") or "").strip())
        if tag == "meta" and (values.get("name") or "").lower() == "robots":
            directives = (values.get("content") or "").lower().replace(",", " ").split()
            self.noindex = self.noindex or "noindex" in directives


def check_sitemap(output: Path) -> tuple[int, list[str]]:
    root = ElementTree.parse(output / "sitemap.xml").getroot()
    if root.tag != f"{SITEMAP}urlset":
        raise ValueError("sitemap.xml must contain a sitemap urlset")

    urls: Counter[str] = Counter()
    for entry in root.findall(f"{SITEMAP}url"):
        locations = entry.findall(f"{SITEMAP}loc")
        if len(locations) != 1 or not (location := (locations[0].text or "").strip()):
            raise ValueError("Each sitemap entry must contain one nonempty loc")
        urls[location] += 1

    pages: Counter[str] = Counter()
    errors: list[str] = []
    for path in sorted(output.rglob("*.html")):
        page = PageMetadata()
        page.feed(path.read_text(encoding="utf-8"))
        page.close()
        if page.noindex:
            continue
        if len(page.canonicals) != 1 or not page.canonicals[0]:
            errors.append(
                f"Expected one canonical URL in {path.relative_to(output).as_posix()}"
            )
            continue
        pages[page.canonicals[0]] += 1

    if not pages:
        errors.append("No indexable pages with canonical URLs found")
    for label, counts in (("canonical URL", pages), ("sitemap URL", urls)):
        errors.extend(
            f"Duplicate {label}: {url}"
            for url, count in sorted(counts.items())
            if count > 1
        )
    errors.extend(
        f"Missing from sitemap: {url}" for url in sorted(pages.keys() - urls.keys())
    )
    errors.extend(
        f"No indexable page for sitemap URL: {url}"
        for url in sorted(urls.keys() - pages.keys())
    )
    return len(pages), errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=Path("dist"))
    output: Path = parser.parse_args().output
    try:
        count, errors = check_sitemap(output)
    except (OSError, ValueError, ElementTree.ParseError) as error:
        print(f"Sitemap check failed: {error}", file=sys.stderr)
        return 1

    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"Sitemap matches {count} indexable pages.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
