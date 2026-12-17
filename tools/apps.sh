#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
source tools/env
BT="$AURA_BT"
ANDROID="$ANDROID_JAR"
for id in "${@}"; do
 S="$PWD/src/$id"
 W="$PWD/work/$id"
 case "$id" in
 home) app=Aura ;;
 startup) app=AuraSetup ;;
 keyboard) app=Teclado ;;
 *) exit 1 ;;
 esac
 mkdir -p "$S/res" "$W"/{class,generated,dex}
 "$BT/aapt2" compile --dir "$S/res" -o "$W/resources.zip"
 "$BT/aapt2" link -o "$W/unsigned.apk" -I "$ANDROID" --auto-add-overlay --manifest "$S/AndroidManifest.xml" --java "$W/generated" "$W/resources.zip"
 javac -encoding UTF-8 -g:none -source 17 -target 17 -classpath "$ANDROID" -d "$W/class" $(find "$W/generated" -name R.java) "$S"/java/*.java
 jar --create --file "$W/ui.jar" -C "$W/class" .
 "$BT/d8" --release --min-api 22 --lib "$ANDROID" --output "$W/dex" "$W/ui.jar"
 (cd "$W/dex" && zip -q -0 "$W/unsigned.apk" classes.dex)
 "$BT/zipalign" -f -p 4 "$W/unsigned.apk" "$W/aligned.apk"
 if [ ! -f "$W/sign.jks" ];then
  umask 077
  openssl rand -hex 24 > "$W/local.secret"
  keytool -genkeypair -keystore "$W/sign.jks" -alias auralocal -keyalg RSA -keysize 2048 -validity 7300 -dname 'CN=Aura Local' -storepass:file "$W/local.secret" >/dev/null
 fi
 "$BT/apksigner" sign --v1-signing-enabled true --ks "$W/sign.jks" --ks-pass file:"$W/local.secret" --out "work/$app.apk" "$W/aligned.apk"
 "$BT/apksigner" verify "work/$app.apk"
 ls -lh "work/$app.apk"
done
