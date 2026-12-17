#!/bin/bash
set -eu
source tools/env
A="$AURA_NDK/../sysroot"
T="$PWD/work/api21"
python3 tools/link.py
# AOSP 5.1.1 does not retry an interrupted blocking read in the manager loop.
# Resume uses a signal to thaw the process. Preserve all other outcomes.
sed '/^void binder_loop(/,$ { /res = ioctl(bs->fd, BINDER_WRITE_READ, \&bwr);/a\        if (res < 0 \&\& errno == EINTR) continue;
}' vendor/aosp/manager/binder.c > work/sm-binder.c
grep -q '== EINTR) continue' work/sm-binder.c
clang --target=aarch64-linux-android21 --sysroot="$A" -fPIE -fvisibility=hidden -ffunction-sections -fdata-sections -O2 -fstack-protector-strong -Isrc/platform -Ivendor/aosp -Ivendor/aosp/manager -DANDROID -DNO_ANDROID_FILESYSTEM_CONFIG_DEVICE_DIRS -DNO_ANDROID_FILESYSTEM_CONFIG_DEVICE_FILES -nostdlib -pie -Wl,--gc-sections,--hash-style=sysv,-z,now,-z,relro,-z,noexecstack,-s -fuse-ld=lld -o work/servicemanager "$T/crtbegin_dynamic.o" vendor/aosp/manager/service_manager.c work/sm-binder.c -Lwork/imports -l log -lselinux -lc -ldl -lm "$AURA_NDK/../lib/clang/18/lib/linux/libclang_rt.builtins-aarch64-android.a" "$T/crtend_android.o"
ls -lh work/servicemanager
