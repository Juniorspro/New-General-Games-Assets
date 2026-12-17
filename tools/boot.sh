#!/bin/bash
set -eu
source tools/env
zig cc -target aarch64-linux-musl -Os -s -static src/boot.c -o work/kw-init
