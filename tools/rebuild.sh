#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
source tools/env
(cd sources && sha256sum -c SHA256SUMS)
python3 tools/prepare.py
bash tools/apps.sh home keyboard startup
bash tools/storage.sh
bash tools/touch.sh
bash tools/service.sh
bash tools/bridge.sh -DAURA_GL
bash tools/boot.sh
bash tools/display.sh gralloc hwcomposer audio.primary
bash tools/graphics.sh
bash tools/codec.sh
clang --target=aarch64-linux-android21 -c src/ashmem.S -o work/ashmem.o
llvm-objcopy -j .text -O binary work/ashmem.o work/ashmem.raw
python3 tools/system.py --release --gl
node tools/vm-web.mjs
if [ "${1:-}" = --system ]; then exit 0; fi
gzip -dc sources/layout.gz >checks/rebuild.layout
python3 tools/tracemap.py work/system.erofs checks/rebuild.pages checks/rebuild.layout
# Always write to a new folder. Avoid mixing stale pieces if the size changes.
dest="$(mktemp -d work/blocks.XXXXXXXX)"
python3 tools/payload.py "$dest" checks/rebuild.pages --level 8 --arm compare --best --width 32 --cold 6
python3 tools/check_media.py "$dest"
# The offline file has no remote URLs. Its revision is metadata only.
rev="$(git rev-parse --verify HEAD 2>/dev/null || printf %040d 0)"
INLINE=1 node tools/html.mjs "$dest" output/Aura-Lite-64-Offline.html "$rev"
