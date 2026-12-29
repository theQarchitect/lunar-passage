#!/usr/bin/env python3
"""Parse authored HTML and verify relative Markdown/HTML links."""

from html.parser import HTMLParser
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]


class ReferenceParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.references: list[str] = []

    def handle_starttag(self, _tag: str, attrs: list[tuple[str, str | None]]) -> None:
        for key, value in attrs:
            if key in {"href", "src"} and value:
                self.references.append(value)


def main() -> int:
    paths = [ROOT / "README.md", ROOT / "SPEC.md", ROOT / "AGENTS.md"]
    paths.extend((ROOT / "docs").rglob("*.md"))
    paths.extend((ROOT / "web").rglob("*.html"))
    errors: list[str] = []
    for path in paths:
        text = path.read_text(encoding="utf-8")
        if path.suffix == ".html":
            parser = ReferenceParser()
            parser.feed(text)
            parser.close()
            references = parser.references
        else:
            references = re.findall(r"\[[^\]]*\]\(([^)]+)\)", text)
        for reference in references:
            target = reference.split()[0].strip("<>")
            if "://" in target or target.startswith("#"):
                continue
            target_path = target.split("#", 1)[0]
            if target_path and not (path.parent / target_path).resolve().exists():
                errors.append(f"{path.relative_to(ROOT)}: missing {target}")
    if errors:
        print("Local-link validation failed:", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 1
    print(f"HTML parse/local-link validation passed ({len(paths)} documents).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
