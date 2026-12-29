#!/usr/bin/env python3
"""Prepare, build, test, and serve the Phaser Lunar Passage game.

Run from the repository root (or any directory; paths are resolved here):

  python3 scripts/play.py prepare
      Verify the v3 Wasm and official logo, then copy both into game-app/public.
  python3 scripts/play.py build
      Verify/copy assets, run `npm ci` in game-app, then `npm run build`.
      The exact static bundle is written to web/play/.
  python3 scripts/play.py serve
      Build unless --no-build is passed, then serve web/play on 127.0.0.1:8001.
  python3 scripts/play.py serve --no-build --port 8001
      Serve an already-built bundle without rebuilding it.
  python3 scripts/play.py dev
      Verify/copy assets and start Vite on 127.0.0.1:5173.
  python3 scripts/play.py test
      Build, run Node adapter/UI tests, then run real headless-Chrome Playwright.
  python3 scripts/play.py install
      Run `npm ci` against game-app/package-lock.json only.

Equivalent direct commands from game-app/:
  npm ci
  npm run build
  npm test
  npx playwright test
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]
GAME_APP = ROOT / "game-app"
WASM_SOURCE = ROOT / "game-core-v3/target/lunar_passage_v3.wasm"
WASM_PUBLIC = GAME_APP / "public/wasm/lunar_passage_v3.wasm"
LOGO_SOURCE = ROOT / "art/brand/qompute-lockup-400.png"
LOGO_PUBLIC = GAME_APP / "public/brand/qompute-lockup-400.png"
MARK_SOURCE = ROOT / "art/brand/qompute-mark-512.png"
OUTPUT = ROOT / "web/play"
LOCKUP_SHA256 = "7ce92d66ddbb2c12cdef7bf9b7a70f5cff4faf7d4e9878e199f73787da2324b6"
MARK_SHA256 = "edcc394e4864d638cd297d59de0752ea6783e65f1177b333f4c1447402c0af2d"
REQUIRED_EXPORTS = {
    "memory",
    "blood_alloc",
    "blood_free",
    "lp_v3_abi_version",
    "lp_v3_rules_version",
    "lp_v3_content_version",
    "lp_v3_max_commands",
    "lp_v3_observe",
    "lp_v3_legal_actions",
    "lp_v3_history",
}


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_wasm() -> str:
    if not WASM_SOURCE.is_file():
        raise SystemExit(f"Missing Blood v3 Wasm: {WASM_SOURCE}")
    data = WASM_SOURCE.read_bytes()
    if len(data) < 8 or data[:4] != b"\0asm":
        raise SystemExit(f"Not a WebAssembly module: {WASM_SOURCE}")
    node = shutil.which("node")
    if not node:
        raise SystemExit("Node.js is required to verify the Blood v3 ABI")
    verifier = r"""
const fs = require('fs');
const path = process.argv[1];
const bytes = fs.readFileSync(path);
(async () => {
  const module = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(module);
  if (imports.length) throw new Error('Blood v3 Wasm must have zero imports');
  const instance = await WebAssembly.instantiate(module, {});
  const e = instance.exports;
  const required = ['memory','blood_alloc','blood_free','lp_v3_abi_version','lp_v3_rules_version','lp_v3_content_version','lp_v3_max_commands','lp_v3_observe','lp_v3_legal_actions','lp_v3_history'];
  for (const name of required) {
    const kind = name === 'memory' ? 'object' : 'function';
    if (typeof e[name] !== kind) throw new Error(`Missing export ${name}`);
  }
  if (e.__wasm_call_ctors) e.__wasm_call_ctors();
  const versions = [e.lp_v3_abi_version(), e.lp_v3_rules_version(), e.lp_v3_content_version(), e.lp_v3_max_commands()];
  if (versions.join(',') !== '3,3,1,160') throw new Error(`Unexpected ABI tuple ${versions}`);
  console.log(JSON.stringify({ bytes: bytes.length, sha256: require('crypto').createHash('sha256').update(bytes).digest('hex'), versions }));
})().catch((error) => { console.error(error.message); process.exit(1); });
"""
    result = subprocess.run([node, "-e", verifier, str(WASM_SOURCE)], cwd=ROOT, check=True, text=True, capture_output=True)
    info = json.loads(result.stdout)
    print(f"Verified Blood v3 Wasm: {info['bytes']} bytes, sha256={info['sha256']}, versions={info['versions']}")
    return info["sha256"]


def verify_logo(path: Path, expected: str, label: str) -> None:
    if not path.is_file():
        raise SystemExit(f"Missing {label}: {path}")
    actual = digest(path)
    if actual != expected:
        raise SystemExit(f"Protected {label} hash changed: {path} is {actual}, expected {expected}")


def prepare() -> None:
    wasm_hash = verify_wasm()
    verify_logo(LOGO_SOURCE, LOCKUP_SHA256, "QomputeAI lockup")
    verify_logo(MARK_SOURCE, MARK_SHA256, "QomputeAI mark")
    WASM_PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    LOGO_PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(WASM_SOURCE, WASM_PUBLIC)
    shutil.copyfile(LOGO_SOURCE, LOGO_PUBLIC)
    if digest(WASM_PUBLIC) != wasm_hash:
        raise SystemExit("Copied Wasm bytes differ from the verified source")
    if digest(LOGO_PUBLIC) != LOCKUP_SHA256:
        raise SystemExit("Copied official QomputeAI lockup bytes differ from the source")
    print(f"Copied verified Wasm to {WASM_PUBLIC.relative_to(ROOT)}")
    print(f"Copied byte-identical official lockup to {LOGO_PUBLIC.relative_to(ROOT)}")


def run(command: list[str], cwd: Path = GAME_APP) -> None:
    print("+ " + " ".join(command))
    subprocess.run(command, cwd=cwd, check=True)


def install() -> None:
    if not (GAME_APP / "package-lock.json").is_file():
        raise SystemExit("game-app/package-lock.json is missing; pin dependencies before building")
    run(["npm", "ci"])


def verify_output() -> None:
    required = [
        OUTPUT / "index.html",
        OUTPUT / "classic.html",
        OUTPUT / "wasm/lunar_passage_v3.wasm",
        OUTPUT / "brand/qompute-lockup-400.png",
    ]
    missing = [str(path.relative_to(ROOT)) for path in required if not path.is_file()]
    if missing:
        raise SystemExit("Build output is missing: " + ", ".join(missing))
    if digest(OUTPUT / "wasm/lunar_passage_v3.wasm") != digest(WASM_SOURCE):
        raise SystemExit("Built Wasm differs from game-core-v3/target")
    if digest(OUTPUT / "brand/qompute-lockup-400.png") != LOCKUP_SHA256:
        raise SystemExit("Built official logo bytes differ from the canonical asset")
    print(f"Verified static bundle at {OUTPUT.relative_to(ROOT)}")


def build(skip_install: bool = False) -> None:
    prepare()
    if not skip_install:
        install()
    run(["npm", "run", "build"])
    verify_output()


def serve(host: str, port: int, no_build: bool, skip_install: bool) -> None:
    if not no_build:
        build(skip_install=skip_install)
    if not OUTPUT.is_dir():
        raise SystemExit("web/play is missing; run `python3 scripts/play.py build` first")

    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(OUTPUT), **kwargs)

        def end_headers(self) -> None:
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            super().end_headers()

    server = ThreadingHTTPServer((host, port), Handler)
    print(f"Serving {OUTPUT.relative_to(ROOT)} at http://{host}:{port}/")
    print("Press Ctrl-C to stop. This is a local-only server; no deployment is configured.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


def test(skip_build: bool) -> None:
    if not skip_build:
        build()
    else:
        prepare()
    run(["npm", "test"])
    run(["npx", "playwright", "test"])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("prepare", help="verify and copy Wasm and official logo")
    sub.add_parser("install", help="run npm ci from the exact lockfile")
    build_parser = sub.add_parser("build", help="build the static game into web/play")
    build_parser.add_argument("--skip-install", action="store_true", help="use existing node_modules")
    serve_parser = sub.add_parser("serve", help="serve web/play locally")
    serve_parser.add_argument("--host", default="127.0.0.1")
    serve_parser.add_argument("--port", type=int, default=8001)
    serve_parser.add_argument("--no-build", action="store_true")
    serve_parser.add_argument("--skip-install", action="store_true")
    dev_parser = sub.add_parser("dev", help="start the Vite development server")
    dev_parser.add_argument("--host", default="127.0.0.1")
    dev_parser.add_argument("--port", type=int, default=5173)
    test_parser = sub.add_parser("test", help="run Node and Playwright tests")
    test_parser.add_argument("--skip-build", action="store_true")
    args = parser.parse_args()

    if args.command == "prepare":
        prepare()
    elif args.command == "install":
        install()
    elif args.command == "build":
        build(skip_install=args.skip_install)
    elif args.command == "serve":
        serve(args.host, args.port, args.no_build, args.skip_install)
    elif args.command == "dev":
        prepare()
        run(["npm", "run", "dev", "--", "--host", args.host, "--port", str(args.port)])
    elif args.command == "test":
        test(skip_build=args.skip_build)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())