#!/usr/bin/env python3
"""Build or serve the dependency-free Lunar Passage browser demo."""
from __future__ import annotations

import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "build/demo-static"
BLOOD = ROOT / ".tools/blood-0.0.25/blood"
LLD_BIN = ROOT / ".tools/lld-bottle/lld/23.1.8/bin"
LOCKUP_HASH = "7ce92d66ddbb2c12cdef7bf9b7a70f5cff4faf7d4e9878e199f73787da2324b6"
MARK_HASH = "edcc394e4864d638cd297d59de0752ea6783e65f1177b333f4c1447402c0af2d"
FILES = (
    "web/demo/index.html",
    "web/demo/demo.css",
    "web/demo/demo.mjs",
    "web/demo/demo-state.mjs",
    "web/blood-wasm-adapter.mjs",
    "web/mission-map.mjs",
    "web/mission-companion.mjs",
    "web/mission-companion-ui.mjs",
    "web/model-metadata.mjs",
    "web/dist/lunar_passage_core.wasm",
    "data/mission-route.v1.json",
    "art/brand/qompute-lockup-400.png",
)


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_brand() -> None:
    checks = {
        ROOT / "art/brand/qompute-lockup-400.png": LOCKUP_HASH,
        ROOT / "art/brand/qompute-mark-512.png": MARK_HASH,
    }
    for path, expected in checks.items():
        actual = digest(path)
        if actual != expected:
            raise SystemExit(f"Protected official logo hash changed: {path.relative_to(ROOT)} is {actual}")


def build_wasm() -> None:
    if not BLOOD.is_file():
        raise SystemExit(f"Pinned Blood compiler is missing: {BLOOD}")
    env = os.environ.copy()
    env["PATH"] = f"{BLOOD.parent}:{LLD_BIN}:{env.get('PATH', '')}"
    subprocess.run(
        [str(BLOOD), "build", "game.core.lp_replay_digest", "--emit", "cdylib", "--target", "wasm32-unknown-unknown", "--opt", "z", "-o", "web/dist/lunar_passage_core.wasm"],
        cwd=ROOT,
        env=env,
        check=True,
    )


def build_static(skip_wasm: bool) -> None:
    verify_brand()
    if not skip_wasm:
        build_wasm()
    missing = [path for path in FILES if not (ROOT / path).is_file()]
    if missing:
        raise SystemExit("Missing demo inputs: " + ", ".join(missing))
    if OUTPUT.exists():
        shutil.rmtree(OUTPUT)
    for relative in FILES:
        source = ROOT / relative
        target = OUTPUT / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
    copied_hash = digest(OUTPUT / "art/brand/qompute-lockup-400.png")
    if copied_hash != LOCKUP_HASH:
        raise SystemExit("Copied official QomputeAI lockup bytes changed")
    print(f"Built static demo at {OUTPUT}")
    print(f"Open /web/demo/ from a server rooted at {OUTPUT}")


def serve(root: Path, host: str, port: int) -> None:
    if not root.is_dir():
        raise SystemExit(f"Serve root does not exist: {root}")
    handler = lambda *args, **kwargs: SimpleHTTPRequestHandler(*args, directory=str(root), **kwargs)
    server = ThreadingHTTPServer((host, port), handler)
    print(f"Serving {root} at http://{host}:{port}/web/demo/")
    print("Press Ctrl-C to stop. No public deployment is configured.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    build_parser = sub.add_parser("build", help="rebuild Wasm and copy the static demo")
    build_parser.add_argument("--skip-wasm", action="store_true", help="copy the currently built Wasm without rebuilding it")
    serve_parser = sub.add_parser("serve", help="serve the source tree or built static bundle locally")
    serve_parser.add_argument("--host", default="127.0.0.1")
    serve_parser.add_argument("--port", type=int, default=8000)
    serve_parser.add_argument("--built", action="store_true", help="serve build/demo-static instead of the source repository")
    args = parser.parse_args()
    if args.command == "build":
        build_static(args.skip_wasm)
    else:
        serve(OUTPUT if args.built else ROOT, args.host, args.port)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
