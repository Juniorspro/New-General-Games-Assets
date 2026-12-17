#!/bin/bash
set -eu
source tools/env
V=vendor/xz-embedded-master
mkdir -p work/codec
for u in src/codec/decode.c "$V"/linux/lib/xz/{xz_crc32,xz_dec_stream,xz_dec_lzma2,xz_dec_bcj}.c; do
 clang --target=wasm32 -c -ffreestanding -nostdlib -mbulk-memory -O3 -flto -Isrc/codec -I"$V/userspace" -I"$V/linux/include/linux" -DXZ_DEC_ARM64 -DXZ_DEC_SINGLE "$u" -o "work/codec/$(basename "$u").o"
done
"${AURA_WASM_LLD:-$AURA_NDK/lld}" -flavor wasm --no-entry --export=decode --export=__heap_base --export-memory --strip-all work/codec/*.o -o work/web/unpack.wasm
ls -l work/web/unpack.wasm
