#!/usr/bin/env python3
"""Validate concept SVG and prototype visual invariants."""
from __future__ import annotations

import base64
import hashlib
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
CONCEPTS = (
    ROOT / "art/concepts/mission-screen.svg",
    ROOT / "art/concepts/airlock-danger.svg",
    ROOT / "art/concepts/mission-network-team.svg",
    ROOT / "art/concepts/mission-route-dossier.svg",
)
MARK_HASH = "edcc394e4864d638cd297d59de0752ea6783e65f1177b333f4c1447402c0af2d"
SVG_NS = "{http://www.w3.org/2000/svg}"


class PrototypeParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.ids: list[str] = []
        self.scripts: list[str] = []
        self.logo: dict[str, str | None] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        if values.get("id"):
            self.ids.append(values["id"] or "")
        if tag == "script" and values.get("src"):
            self.scripts.append(values["src"] or "")
        if tag == "img" and values.get("src") == "../../art/brand/qompute-lockup-400.png":
            self.logo = values


def fail(errors: list[str], path: Path, message: str) -> None:
    errors.append(f"{path.relative_to(ROOT)}: {message}")


def main() -> int:
    errors: list[str] = []
    embedded = re.compile(r"^data:image/png;base64,([A-Za-z0-9+/=]+)$")
    for path in CONCEPTS:
        try:
            root = ET.parse(path).getroot()
        except (OSError, ET.ParseError) as error:
            fail(errors, path, f"invalid SVG/XML: {error}")
            continue
        if root.get("width") != "1600" or root.get("height") != "900" or root.get("viewBox") != "0 0 1600 900":
            fail(errors, path, "must retain the exact 1600×900 viewBox and dimensions")
        if root.get("role") != "img" or not root.get("aria-labelledby"):
            fail(errors, path, "must expose an accessible image role and title/description references")
        if root.find(f"{SVG_NS}title") is None or root.find(f"{SVG_NS}desc") is None:
            fail(errors, path, "must contain title and description elements")
        if root.findall(f".//{SVG_NS}filter"):
            fail(errors, path, "filters are forbidden on concept plates")
        if not root.findall(f".//{SVG_NS}pattern") or not root.findall(f".//{SVG_NS}mask"):
            fail(errors, path, "must use bounded vector patterns and masks")
        images = root.findall(f".//{SVG_NS}image")
        if len(images) != 1:
            fail(errors, path, f"expected one embedded official mark image, found {len(images)}")
        else:
            href = images[0].get("href") or images[0].get("{http://www.w3.org/1999/xlink}href") or ""
            match = embedded.fullmatch(href)
            if not match:
                fail(errors, path, "official mark must be an embedded PNG data URI with no external subresource")
            else:
                digest = hashlib.sha256(base64.b64decode(match.group(1), validate=True)).hexdigest()
                if digest != MARK_HASH:
                    fail(errors, path, f"embedded mark hash changed to {digest}")
        for image in images:
            if image.get("width") != "512" or image.get("height") != "512":
                fail(errors, path, "embedded official mark must preserve its 512×512 aspect ratio")

    route_concept = (ROOT / "art/concepts/mission-route-dossier.svg").read_text(encoding="utf-8")
    for phrase in ("SCHEMATIC", "NOT TO SCALE", "REFERENCE FRAME", "SYSTEM GATE", "INTER-LEVEL", "NOT LIVE"):
        if phrase not in route_concept:
            fail(errors, ROOT / "art/concepts/mission-route-dossier.svg", f"missing required route context: {phrase}")

    html_path = ROOT / "web/prototype/index.html"
    html = html_path.read_text(encoding="utf-8")
    parser = PrototypeParser()
    parser.feed(html)
    parser.close()
    duplicates = sorted({value for value in parser.ids if parser.ids.count(value) > 1})
    if duplicates:
        fail(errors, html_path, f"duplicate IDs: {', '.join(duplicates)}")
    for required in ("main-content", "mission-map", "qomputeai-mission-companion"):
        if required not in parser.ids:
            fail(errors, html_path, f"missing protected ID #{required}")
    expected_scripts = {"./mission-map-bootstrap.mjs", "./mission-companion-bootstrap.mjs"}
    if set(parser.scripts) != expected_scripts:
        fail(errors, html_path, f"module bootstraps changed: {parser.scripts}")
    if not parser.logo or parser.logo.get("width") != "380" or parser.logo.get("height") != "400":
        fail(errors, html_path, "official lockup dimensions or aspect ratio changed")
    for structural in (
        "@media (prefers-reduced-motion: reduce)",
        "@media (forced-colors: active)",
        "mission-map__skip-motion",
        "mission-map__route-progress",
        "mission-map__gate-readout",
    ):
        if structural not in html:
            fail(errors, html_path, f"missing visual/accessibility structure: {structural}")

    if errors:
        print("Visual invariant check failed:", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 1
    print(f"Visual invariant check passed ({len(CONCEPTS)} concepts and prototype checked).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
