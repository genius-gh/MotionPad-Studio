# tools

- `check-public.py`: the content check that runs before every commit (`python3 tools/check-public.py`) and over history before a push (`--history`).
- `release-pack.mjs`: makes the release file (`npm run pack:release`, or `node tools/release-pack.mjs [--out <dir>]`): `npm pack` renamed to `motionpad-studio.tgz`, the fixed name the install line downloads; prints the file count, the size and the sha256 and runs `check-public.py` over the packed files. It uploads nothing itself: `.github/workflows/release.yml` runs it when a release is published (see CONTRIBUTING.md, Releasing).
