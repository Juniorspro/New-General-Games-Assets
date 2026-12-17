#!/bin/bash
set -eu
source tools/env
python3 tools/link.py
A="$AURA_NDK/../sysroot"
T="$A/usr/lib/aarch64-linux-android/29"
python3 src/graphics/generate.py "$A/usr/include"
clang --target=aarch64-linux-android21 --sysroot="$A" -Wall -Wextra -Wno-unused-parameter -Wno-gnu-designator -fstack-protector-strong -O3 -fPIC -Ivendor/hal -Iwork/graphics -c src/graphics/driver.c -o work/graphics/driver.o
clang --target=aarch64-linux-android21 -fuse-ld=lld -nostdlib -shared -Wl,-z,defs,--hash-style=sysv,-z,relro,-z,now,-z,noexecstack,-s -Wl,-soname,libGLES_android.so work/graphics/driver.o -Lwork/imports -L"$T" -lc -lcutils -lhardware -llog -ldl -lm "$AURA_NDK/../lib/clang/18/lib/linux/libclang_rt.builtins-aarch64-android.a" -o work/graphics/libGLES_android.so
ls -lh work/graphics/libGLES_android.so
