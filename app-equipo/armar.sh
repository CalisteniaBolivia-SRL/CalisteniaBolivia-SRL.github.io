#!/bin/bash
# Arma y firma la app «Capitalcorp Equipo» sin Gradle. Uso:
#   BT=<carpeta build-tools de Android 34> AJ=<android.jar de la plataforma 34> LLAVE=<archivo .jks> CLAVE=<archivo con la contraseña> ./armar.sh
# La clave de firma NUNCA va al repositorio (ver LEEME.md).
set -e
cd "$(dirname "$0")"
T=$(mktemp -d)
SALIDA=../dashboard/app/capitalcorp-equipo.apk
"$BT/aapt2" compile --dir res -o "$T/res.zip"
"$BT/aapt2" link -o "$T/base.apk" -I "$AJ" --manifest AndroidManifest.xml --min-sdk-version 24 --target-sdk-version 34 --java "$T/gen" "$T/res.zip"
mkdir -p "$T/obj" "$T/dex"
javac -nowarn --release 8 -cp "$AJ" -d "$T/obj" $(find "$T/gen" src -name "*.java")
"$BT/d8" --release --min-api 24 --lib "$AJ" --output "$T/dex" $(find "$T/obj" -name "*.class")
(cd "$T/dex" && zip -q -j ../base.apk classes.dex)
"$BT/zipalign" -f 4 "$T/base.apk" "$T/alineada.apk"
"$BT/apksigner" sign --ks "$LLAVE" --ks-pass "file:$CLAVE" --out "$SALIDA" "$T/alineada.apk"
"$BT/apksigner" verify "$SALIDA" && echo "Lista: dashboard/app/capitalcorp-equipo.apk"
rm -rf "$T" "$SALIDA.idsig"
