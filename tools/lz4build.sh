#!/bin/bash
set -eu
cd "$(dirname "$0")"/..
zig cc -O3 -target wasm32-freestanding -mbulk-memory -msimd128 -DLZ4_FREESTANDING=1 -DLZ4_memcpy=__builtin_memcpy -DLZ4_memset=__builtin_memset -DLZ4_memmove=__builtin_memmove -Wl,--no-entry -Wl,--export=LZ4_compress_fast -Wl,--export=LZ4_decompress_safe -Wl,--export=__heap_base -Wl,--export-memory -Wl,--strip-all -o work/quick.wasm tools/lz4-1.10.0/lib/lz4.c
ls -lh work/quick.wasm
