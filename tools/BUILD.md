# Building the browser runtime

The runtime file contains only the Linux and browser engine, the read-only media adapter, the local session codec and the notices. The binary is a concatenation of gzip streams. Their names, offsets and lengths are in runtime-index.json. Every user starts with an empty local data disk.

Build from this branch root using Node.js 22 or later, Zig with a wasm32-freestanding target and npm. Source links and author notices are in [legal](../legal/README.md).

1. Put the [unkernel source at the pinned commit](https://github.com/Aditya1404Sal/unkernel/archive/e1f86ae0c281c4096c0d0b0b283958580a28d1b4.zip) in vendor/unkernel. Its kernel/build.sh specifies the exact Linux commit, configuration, toolchain and patches. The original kernel is unmodified here.
2. Unpack the [Wasmdroid release page](https://github.com/Aditya1404Sal/wasmdroid/releases/download/v0.0.1/wasmdroid-page.zip) into vendor/wasmdroid. Its SHA-256 is 6daa8e78ab22555c44db313e0c12d55e1583e4ff0b9abcc0e6a0c3dc9d743460. The build verifies the kernel digest.
3. Extract [LZ4 v1.10.0 source](https://github.com/lz4/lz4/archive/refs/tags/v1.10.0.tar.gz) to tools/lz4-1.10.0.
4. Run the commands below. The tools compile the local memory codec, adapt the browser SDK to use in-memory module URLs and disable automatic granting of runtime permissions during installation.

```sh
mkdir -p work
npm ci --prefix tools
bash tools/lz4build.sh
node tools/runtime.mjs
```

Outputs are work/launch.bin and work/launch.json. Exact binary hashes can differ with compiler versions. The launcher accepts only its own pinned hashes.

## Building an Android 17 image

Use the read-only system image from the same Wasmdroid release. The build never opens a writable user partition. This distribution uses the pinned Linux and Android versions in the [license directory](../legal/README.md). WebView and Android's binary notices stay in the image.

* Put [android-25b3694716302df8.erofs](https://github.com/Aditya1404Sal/wasmdroid/releases/download/v0.0.1/android-25b3694716302df8.erofs) into vendor/. It must have SHA-256 25b3694716302df89192b2b07dece3faf82a100e4ef8aae6566af6a4d2309847 if reproduced from the release. Use the validated physical digest below as the final check.
* Use Python 3.11 or later. Provide erofs-utils 1.8.6 compiled with zstd support as tools/sys/usr/bin/{mkfs.erofs,fsck.erofs,dump.erofs}. Use Android platform 37 in tools/api/android-37.0 and Build Tools 37 in tools/sdk/android-37.0. Set JAVA_HOME to JDK 21 and make keytool, zip and openssl available on PATH. Use local signing keys. The scripts create test keys in work/ if none exist. Never publish them.
* The source artwork for the backgrounds is generated in tools/land.mjs. To regenerate, install FFmpeg, create checks/ and run node tools/land.mjs. The WebP resources in the Android module are already generated.

```sh
mkdir -p work checks
python3 tools/unpack-os.py
python3 tools/metadata.py
bash tools/home.sh
bash tools/keyboard.sh
LITE_HOME=1 LITE_IME=1 TUNE=1 LEVEL=18 python3 tools/trim-os.py zeta
```

The original physical image is verified against SHA-256 01e0208bc155720ff9e49173c8d628f0bef78cb06b5598c18a61a7cec1a8aa33. The EROFS image is rebuilt with original permissions, capabilities and labels. Local signing changes APK hashes, which in turn changes the output identity. This build runs the ART first-boot compiler in lazy mode. The Android package manager still checks installed APKs.

To regenerate the layout for the released read-only image use the supplied clean first-boot read traces. The CSV columns are relative milliseconds, first byte and last byte. The traces contain only file offsets. For a new guest, record fresh reads with the browser and collect the same columns, or start with a single 0,0,65535 row to load the remaining pages on demand. Trace bytes are offsets into the exact physical image and must not point outside it.

```sh
cp tools/zeta-*.csv work/
python3 tools/chunks.py zeta zeta-ra8 r1 zeta-wide
python3 tools/verify-media.py r1
```

Each system part contains up to 64 reordered 64 KiB EROFS blocks. The manifest includes the full SHA-256 of each part and individual 128-bit SHA-256 prefixes per 512 KiB segment. The loader can make verified segments available while a response is arriving. The order map reconstructs the unchanged guest block addressing. The media is read-only. Changes made on the virtual device, browser caches and suspension files stay local.
