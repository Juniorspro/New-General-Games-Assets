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
