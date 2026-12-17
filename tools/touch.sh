#!/bin/bash
set -eu
source tools/env
W="$PWD/work/touch"
ANDROID="$ANDROID_JAR"
mkdir -p "$W"/{class,dex}
javac -encoding UTF-8 -g:none -source 17 -target 17 -classpath "$ANDROID" -d "$W/class" src/touch/Fingers.java
jar --create --file "$W/classes.jar" -C "$W/class" .
d8 --release --min-api 22 --lib "$ANDROID" --output "$W/dex" "$W/classes.jar"
(cd "$W/dex" && zip -q -0 "$W/aura-touch.jar" classes.dex)
ls -lh "$W/aura-touch.jar"
