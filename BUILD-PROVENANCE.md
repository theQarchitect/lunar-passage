# Blood Wasm build provenance

This file records the reproducible local build for `web/dist/lunar_passage_core.wasm`. The output directory is intentionally ignored; provenance remains reviewable outside `web/dist/`.

- Built at: `2026-12-28T00:58:25Z`
- Working directory: `/Users/q/code/lunar-passage`
- Blood workspace toolchain: `0.0.25` (`workspace.blood`)
- Blood binary: `.tools/blood-0.0.25/blood`
- Blood version: `blood 0.0.25`, store vintage `#e480e909`, host `aarch64-apple-darwin`
- Blood binary SHA-256: `50913458f1b8177e8a094bb49efec55f5c7d13c6fedd06feef828207a2eba1c6`
- Linker: `.tools/lld-bottle/lld/23.1.8/bin/wasm-ld`
- Linker version: `Homebrew LLD 23.1.8`
- Linker binary SHA-256: `3f40d62235c78603b4438bdc98192eb19e539877ae60277bf1d0f5189b71a9b8`
- Output size: `19,709` bytes
- Output SHA-256: `35eeddcf1f869e31afaa8a85313fff47f35420140864139f4c6bd31c4d9ed8d5`
- Blood ABI version: `2`
- Blood rules version: `2`

Exact command:

```sh
cd /Users/q/code/lunar-passage
export PATH="$PWD/.tools/blood-0.0.25:$PWD/.tools/lld-bottle/lld/23.1.8/bin:$PATH"
blood build game.core.lp_replay_digest --emit cdylib --target wasm32-unknown-unknown --opt z -o web/dist/lunar_passage_core.wasm
```

Verification:

```sh
shasum -a 256 web/dist/lunar_passage_core.wasm
# 35eeddcf1f869e31afaa8a85313fff47f35420140864139f4c6bd31c4d9ed8d5
```

Protected brand assets were not modified by this build:

- `art/brand/qompute-lockup-400.png`: `7ce92d66ddbb2c12cdef7bf9b7a70f5cff4faf7d4e9878e199f73787da2324b6`
- `art/brand/qompute-mark-512.png`: `edcc394e4864d638cd297d59de0752ea6783e65f1177b333f4c1447402c0af2d`
