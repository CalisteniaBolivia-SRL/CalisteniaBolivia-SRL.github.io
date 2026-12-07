#!/bin/bash
# Arma y firma la app «Pantalla Calistenia» sin Gradle. Uso:
#   BT=<carpeta build-tools de Android> AJ=<android.jar> LLAVE=<archivo .jks> CLAVE=<archivo con la contraseña> ./armar.sh
# La clave de firma NUNCA va al repositorio (ver LEEME.md).
set -e
cd "$(dirname "$0")"
T=$(mktemp -d)
"$BT/aapt2" compile --dir res -o "$T/res.zip"
"$BT/aapt2" link -o "$T/base.apk" -I "$AJ" --manifest AndroidManifest.xml --min-sdk-version 21 --target-sdk-version 28 --java "$T/gen" "$T/res.zip"
mkdir -p "$T/obj" "$T/dex"
javac --release 8 -cp "$AJ" -d "$T/obj" $(find "$T/gen" src -name "*.java")
"$BT/d8" --release --min-api 21 --lib "$AJ" --output "$T/dex" $(find "$T/obj" -name "*.class")
(cd "$T/dex" && zip -q -j ../base.apk classes.dex)
"$BT/zipalign" -f 4 "$T/base.apk" "$T/alineada.apk"
"$BT/apksigner" sign --ks "$LLAVE" --ks-pass "file:$CLAVE" --out ../dashboard/app/pantalla-calistenia.apk "$T/alineada.apk"
"$BT/apksigner" verify ../dashboard/app/pantalla-calistenia.apk && echo "Lista: dashboard/app/pantalla-calistenia.apk"
rm -rf "$T" ../dashboard/app/pantalla-calistenia.apk.idsig
