#!/bin/bash
# Compile the emulated storage configuration for the free API 22 SDK.
# Its AOSP emulator platform signing identity is public and only for experiments.
set -eu
source tools/env
K=work/keys/aosp-demo
D=work/storagemap
S=src/storage
F=work/orig/tree/framework/framework-res.apk
mkdir -p "$D/res/xml" "$K"
chmod 0700 "$K"
verify(){ echo "$1  $2" | sha256sum -c -; }
demo_file(){
 local name="$1"
 if [ ! -f "$K/$name" ];then
  curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error --retry 3 --max-time 90 "https://raw.githubusercontent.com/aosp-mirror/platform_build/android-5.1.1_r25/target/product/security/$name" -o "$K/$name"
 fi
 verify "$2" "$K/$name"
}
verify cfd167b9e61ed07682455c96b2b0e6815b0bd9acff5bffb8eb3d09a4e1a89fce "$F"
demo_file platform.x509.pem 9837de028f460c35cc8d3fa45f14eecce30f6fbfe4b93d399aef1acb80c20d14
demo_file platform.pk8 1ad8ef556870edb70f69a9d3c112544c07de5162ba440d84d33f8bb0c5962875
aapt2 compile --dir "$S/res" -o "$D/xml.zip"
aapt2 link -o "$D/table.apk" -I "$F" --manifest "$S/AndroidManifest.xml" "$D/xml.zip"
unzip -p "$D/table.apk" res/xml/storage_list.xml >"$D/res/xml/storage_list.xml"
chmod 0600 "$D/res/xml/storage_list.xml"
touch -t 202101010000 "$D/res/xml/storage_list.xml"
cp "$F" "$D/res.apk"
chmod 0644 "$D/res.apk"
(
 cd "$D"
 zip -q -d res.apk 'META-INF/*' res/xml/storage_list.xml
 zip -q -X res.apk res/xml/storage_list.xml
)
zipalign -f 4 "$D/res.apk" "$D/aligned.apk"
apksigner sign --key "$K/platform.pk8" --cert "$K/platform.x509.pem" --min-sdk-version 21 --v1-signer-name CERT --v1-signing-enabled true --v2-signing-enabled false --v3-signing-enabled false --v4-signing-enabled false --out "$D/framework-res.apk" "$D/aligned.apk"
apksigner verify --min-sdk-version 21 --max-sdk-version 22 --print-certs "$D/framework-res.apk" | grep -F 'c8a2e9bccf597c2fb6dc66bee293fc13f2fc47ec77bc6b2b0d52c11f51192ab8'
python3 - "$F" "$D/framework-res.apk" <<'PY'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as a,zipfile.ZipFile(sys.argv[2]) as b:
 names=lambda z:{n for n in z.namelist() if not n.startswith("META-INF/")}
 assert names(a)==names(b)
 assert [n for n in names(a) if a.read(n)!=b.read(n)]==["res/xml/storage_list.xml"]
PY
