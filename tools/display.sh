#!/bin/bash
set -eu
source tools/env
python3 tools/link.py
A="$AURA_NDK/../sysroot"
T="$A/usr/lib/aarch64-linux-android/29"
for target in "$@";do
 clang --target=aarch64-linux-android21 --sysroot="$A" -Wall -Wextra -Wno-unused-parameter -Wno-gnu-designator -O3 -fPIC -fstack-protector-strong -Ivendor/hal -c src/display/$target.c -o work/$target.o
 clang --target=aarch64-linux-android21 -fuse-ld=lld -nostdlib -shared -Wl,-z,defs,--hash-style=sysv,-z,relro,-z,now,-z,noexecstack,-s -Wl,-soname,$target.aura.so  work/$target.o -Lwork/imports -L"$T" -lc -lcutils -lhardware -llog -ldl -lm "$AURA_NDK/../lib/clang/18/lib/linux/libclang_rt.builtins-aarch64-android.a"  -o work/$target.aura.so
 ls -lh work/$target.aura.so
done
