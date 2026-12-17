#!/bin/bash
set -eu
source tools/env
zig cc -target aarch64-linux-musl -Os -s -static "$@" src/rom/bridge.c -o work/aurad
