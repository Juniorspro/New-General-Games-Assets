# Build Aura Lite 64

Use a fresh Linux x86-64 checkout and run all commands from the repository root. There are three independent layers. The HTML launcher is a local browser interface. The numbered blocks contain the Android system, the virtual machine, and an index. The source archives provide build inputs and license compliance materials. The launcher requests only the numbered blocks.

## Verify the published blocks

Use Python 3.12 or later and XZ Utils 5.8.1 with the ARM64 BCJ filter. No Android toolchain is needed to verify the release.

```sh
(cd sources && sha256sum -c SHA256SUMS)
python3 tools/check_media.py a64 -
```

This decodes every compressed stream, checks the length and SHA-256 of each piece, verifies the kernel and hashes every reconstructed system page. Supply the path of a local EROFS file in place of the dash for a byte-for-byte comparison.

## Rebuild the HTML without rebuilding Android

Install Node.js 24, npm, Python 3.12 or later, unzip and Android NDK r27d. You can select an existing toolchain by setting `AURA_NDK` to its `toolchains/llvm/prebuilt/linux-x86_64/bin` folder. The release used NDK clang 18.0.4 and LLD 23.1.5 for the XZ decoder. By default the script uses the NDK linker. Set `AURA_WASM_LLD` to the full path of an alternative `lld` binary to match the release toolchain.

```sh
source tools/env
npm install --prefix tools --no-audit --no-fund --no-save --package-lock=false esbuild@0.28.2
python3 tools/prepare.py --launcher
bash tools/codec.sh
rev=$(git log -1 --format=%H -- a64/manifest.json)
node tools/html.mjs a64 output/Aura-Lite-64.html "$rev"
INLINE=1 node tools/html.mjs a64 output/Aura-Lite-64-Offline.html "$rev"
python3 -x output/Aura-Lite-64-Offline.html
```

Open `http://127.0.0.1:8722/` in a current desktop Chromium browser with WebAssembly JSPI. The listener serves only the specified HTML on loopback. It sets cross-origin isolation headers for multiple virtual CPUs. Ctrl+C closes it. The offline file contains all blocks as Base64. The compact launcher uses the pinned asset revision on GitHub, a jsDelivr fallback and the branch as a last resort. Every copy has to match the hashes embedded in that HTML. For a private test host supply an absolute URL ending in a slash as the fourth argument to `tools/html.mjs`.

## Rebuild the system

Also install JDK 21, OpenSSL, zip, curl, binutils, cpio, debugfs from e2fsprogs, erofs-utils 1.8.6, Zig 0.14.1, Android SDK build-tools 37.0.0 and the Android API 22 platform jar. Start from a clean workspace with several GiB of available space. Review and accept the respective tool licenses before installing the SDK and NDK. `tools/env` uses `ANDROID_HOME` or `ANDROID_SDK_ROOT`. The `AURA_BT`, `AURA_NDK`, `ANDROID_JAR` and `AURA_CRT21` environment variables can select alternate installation paths. Point `AURA_CRT21` to the NDK's AArch64 API 21 CRT object directory if the NDK toolchain is split.

Run the npm install command above once. Then run the full build.

```sh
bash tools/rebuild.sh
```

The script fetches the original AOSP system image and Wasmdroid distribution over HTTPS. Their hashes are pinned in `tools/prepare.py`. To work from local downloads place the two original ZIPs in `vendor` before running the script. Use `bash tools/rebuild.sh --system` to stop after generating the VM adapter and `work/system.erofs`. To save build time while experimenting with the compression stage omit `--best` from the packaging command.

The Android SDK emulator uses a **public AOSP test signing identity**. The system is suitable for local tests with trusted software only. Never use that identity for personal or release signing. The build keeps the keys outside Git.

The compiled storage configuration in `src/storage` selects Android's emulated volume. `tools/storage.sh` checks the exact upstream framework package and the two standard emulator test-signing inputs from the [AOSP 5.1.1 build tree](https://android.googlesource.com/platform/build/+/android-5.1.1_r25/target/product/security/). It verifies the Android v1 signature, the original signer identity, and the contents of all non-signature entries. The sole resource changed is `res/xml/storage_list.xml`. The stock Android sdcard service exposes that volume to apps using the guest's own FUSE mount. The web page never mounts a directory from the host computer.

After `tools/graphics.sh`, run `node tools/test_uniforms.mjs` to check all 19 integer, floating-point and matrix uniform mappings used by the GLES 2.0 bridge.

The build creates new signing keys for Aura, its keyboard and first-run helper. Keep the contents of `work/` local. The choice of signing keys, ZIP timestamps, linker and Android tools can change the resulting hashes. A new ROM needs its own manifest and HTML. Use a separate origin or browser profile for rebuilt systems signed with different keys.

The anonymous, compressed page layout in `sources/layout.gz` contains hashes of read-only system pages and their first-read priorities. It schedules startup data. Unmatched pages stay available through the remaining compressed blocks. The packer deduplicates identical 4 KiB pages and generates zero pages without storing them. The decoder runs in browser workers. It checks XZ CRC32 and each downloaded part is authenticated against a SHA-256 digest from the distribution's HTML. User applications, writable disks, RAM snapshots and personal data are excluded from the image build.

## Kernel and third-party source

See [legal/README.md](legal/README.md) for upstream versions and credits. These commands unpack the exact source archives stored beside the binary distribution.

```sh
mkdir -p work/source
cat sources/linux-7.3.4.tar.xz.* >work/source/linux-7.3.4.tar.xz
echo 'b11b6df8295e8e991ff040b71aaa4994a8b55caa23b6b092907f195b5840fd1f  work/source/linux-7.3.4.tar.xz' | sha256sum -c -
tar -xJf work/source/linux-7.3.4.tar.xz -C work/source
tar -xjf sources/busybox-1.37.0.tar.bz2 -C work/source
tar -xzf sources/aports-busybox-1.37.0-r31.tar.gz -C work/source
python3 tools/prepare.py --launcher
```

The unkernel checkout under `vendor/unkernel` contains the kernel patches, toolchain wrappers, configuration, initramfs and bundling scripts. Follow `kernel/README.md`, `kernel/build.sh` and `guest/base/pins.sh` there to rebuild that layer. The Alpine source tree includes APKBUILD, BusyBox configuration and distribution patches. The AOSP source archives contain the Android makefiles for their respective components. The published bundle uses the unmodified Wasmdroid kernel binary pinned to SHA-256 `0433c03a3d55a6357aaedfffe247c34807026c90a97af46254509e02863c02cc`. To use a custom kernel, verify its provenance and update the kernel digest checks in the packaging and verification scripts.
