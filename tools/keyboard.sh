#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
S="$PWD/src/keyboard"
W="$PWD/work/keyboard"
BT="$PWD/tools/sdk/android-37.0"
JDK="${JAVA_HOME:-$PWD/tools/jdk/usr/lib/jvm/java-21-openjdk-amd64}"
ANDROID="$PWD/tools/api/android-37.0/android.jar"
mkdir -p "$W"/{class,generated,dex}
"$BT/aapt2" compile --dir "$S/res" -o "$W/resources.zip"
"$BT/aapt2" link -o "$W/unsigned.apk" -I "$ANDROID" --auto-add-overlay --manifest "$S/AndroidManifest.xml" --java "$W/generated" "$W/resources.zip"
"$JDK/bin/javac" -encoding UTF-8 -g:none -source 17 -target 17 -classpath "$ANDROID" -d "$W/class" "$W/generated/local/aura/teclas/R.java" "$S"/java/*.java
"$JDK/bin/jar" --create --file "$W/ui.jar" -C "$W/class" .
"$BT/d8" --release --min-api 30 --lib "$ANDROID" --output "$W/dex" "$W/ui.jar"
(cd "$W/dex" && zip -q -0 "$W/unsigned.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$W/unsigned.apk" "$W/aligned.apk"
if [ ! -f "$W/sign.jks" ];then
 umask 077
 openssl rand -hex 24 > "$W/local.secret"
 keytool -genkeypair -keystore "$W/sign.jks" -alias aurateclas -keyalg RSA -keysize 2048 -validity 7300 -dname 'CN=Teclado Aura Local' -storepass:file "$W/local.secret" >/dev/null
fi
"$BT/apksigner" sign --ks "$W/sign.jks" --ks-pass file:"$W/local.secret" --out work/Teclado.apk "$W/aligned.apk"
"$BT/apksigner" verify work/Teclado.apk
ls -lh work/Teclado.apk
