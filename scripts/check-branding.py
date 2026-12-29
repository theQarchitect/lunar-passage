#!/usr/bin/env python3
"""Check authored product surfaces for unbranded computing labels."""

from __future__ import annotations

import base64
import binascii
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INCLUDED = ("README.md", "SPEC.md", "AGENTS.md", "docs", "art", "web", "protocol", "deploy/worker")
TEXT_SUFFIXES = {".md", ".html", ".svg", ".json", ".jsonc", ".ts"}
EXCLUDED_NAMES = {"package-lock.json"}
EXCLUDED_PARTS = {"node_modules", ".git", ".wrangler", "coverage", "dist"}

FORBIDDEN = (
    (re.compile(r"\bAI teammate\b", re.IGNORECASE), "use QomputeAI Mission Companion"),
    (re.compile(r"\bAI assistant\b", re.IGNORECASE), "use QomputeAI Mission Companion"),
    (re.compile(r"\bflight computer\b", re.IGNORECASE), "use QomputeAI FlightCore"),
    (re.compile(r"\bguidance computer\b", re.IGNORECASE), "use QomputeAI Guidance"),
)
VISIBLE_SVG_LABELS = (
    re.compile(r">\s*DIAGNOSTICS?\s*<", re.IGNORECASE),
    re.compile(r">\s*GUIDANCE(?:\s+[^<]*)?<", re.IGNORECASE),
)
FULL_COMPANION = "QomputeAI Mission Companion"
SHORT_COMPANION = "Mission Companion"
CANONICAL_ASSETS = {
    "art/brand/qompute-lockup-400.png": "7ce92d66ddbb2c12cdef7bf9b7a70f5cff4faf7d4e9878e199f73787da2324b6",
    "art/brand/qompute-mark-512.png": "edcc394e4864d638cd297d59de0752ea6783e65f1177b333f4c1447402c0af2d",
}
LEGACY_FILENAME = "qomputeai-" + "wordmark.svg"
LEGACY_ASSET = ROOT / "art/brand" / LEGACY_FILENAME
LEGACY_REFERENCE = LEGACY_FILENAME
CONCEPT_SVGS = (
    ROOT / "art/concepts/mission-screen.svg",
    ROOT / "art/concepts/airlock-danger.svg",
    ROOT / "art/concepts/mission-network-team.svg",
    ROOT / "art/concepts/mission-route-dossier.svg",
)
EMBEDDED_PNG = re.compile(r"data:image/png;base64,([A-Za-z0-9+/=]+)")


def authored_files() -> list[Path]:
    files: set[Path] = set()
    for entry in INCLUDED:
        path = ROOT / entry
        if path.is_file():
            files.add(path)
            continue
        for candidate in path.rglob("*"):
            if not candidate.is_file() or candidate.suffix.lower() not in TEXT_SUFFIXES:
                continue
            if candidate.name in EXCLUDED_NAMES or any(part in EXCLUDED_PARTS for part in candidate.parts):
                continue
            files.add(candidate)
    return sorted(files)


def main() -> int:
    failures: list[str] = []
    checked = 0

    for relative, expected_hash in CANONICAL_ASSETS.items():
        path = ROOT / relative
        if not path.is_file():
            failures.append(f"{relative}: canonical official brand asset is missing")
            continue
        actual_hash = hashlib.sha256(path.read_bytes()).hexdigest()
        if actual_hash != expected_hash:
            failures.append(f"{relative}: expected SHA-256 {expected_hash}, got {actual_hash}")

    if LEGACY_ASSET.exists():
        failures.append(f"{LEGACY_ASSET.relative_to(ROOT)}: removed temporary logo must not reappear")

    official_mark_hash = CANONICAL_ASSETS["art/brand/qompute-mark-512.png"]
    for concept in CONCEPT_SVGS:
        text = concept.read_text(encoding="utf-8")
        matches = EMBEDDED_PNG.findall(text)
        if len(matches) != 1:
            failures.append(f"{concept.relative_to(ROOT)}: expected exactly one embedded official PNG mark, found {len(matches)}")
            continue
        try:
            embedded = base64.b64decode(matches[0], validate=True)
        except (ValueError, binascii.Error) as error:
            failures.append(f"{concept.relative_to(ROOT)}: invalid embedded PNG data: {error}")
            continue
        embedded_hash = hashlib.sha256(embedded).hexdigest()
        if embedded_hash != official_mark_hash:
            failures.append(f"{concept.relative_to(ROOT)}: embedded mark hash {embedded_hash} is not the canonical official mark")

    for path in authored_files():
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue
        checked += 1
        relative = path.relative_to(ROOT)
        if LEGACY_REFERENCE in text:
            failures.append(f"{relative}: reference to removed temporary logo must not reappear")
        if SHORT_COMPANION in text:
            first_short = text.index(SHORT_COMPANION)
            first_full = text.find(FULL_COMPANION)
            if first_full < 0 or first_full > first_short:
                failures.append(f"{relative}: introduce '{FULL_COMPANION}' before the short form")
        for line_number, line in enumerate(text.splitlines(), 1):
            # Technical threat/actor discussion can opt out without excluding its whole file.
            if "brand-check: allow-generic" in line:
                continue
            for pattern, guidance in FORBIDDEN:
                if pattern.search(line) and "QomputeAI" not in line:
                    failures.append(f"{relative}:{line_number}: {guidance}: {line.strip()}")
            if path.suffix.lower() == ".svg":
                for pattern in VISIBLE_SVG_LABELS:
                    if pattern.search(line) and "QomputeAI" not in line:
                        failures.append(f"{relative}:{line_number}: brand visible computing label with QomputeAI: {line.strip()}")
    if failures:
        print("QomputeAI branding check failed:", file=sys.stderr)
        for failure in failures:
            print(f"- {failure}", file=sys.stderr)
        return 1
    print(f"QomputeAI branding check passed ({checked} authored files checked).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
