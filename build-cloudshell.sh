#!/usr/bin/env bash
# Compile les deux APK (Kuvam Patron, Kuvam Atelier) dans Google Cloud Shell,
# les signe avec la clé de Kuvam et les place sur le site pour le téléchargement.
#
#   bash build-cloudshell.sh            -> compile et copie les APK dans ~/kuvam-erp/public/apk/
#
# La clé de signature est créée une seule fois dans ~/kuvam-keys (jamais dans le dépôt).
# GARDEZ UNE COPIE DE CE DOSSIER : sans la même clé, les téléphones refusent les mises à jour.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
SDK="$HOME/android-sdk"
GRADLE_VERSION=8.7
GRADLE="$HOME/gradle-$GRADLE_VERSION/bin/gradle"
KEYS="$HOME/kuvam-keys"
SITE="$HOME/kuvam-erp"
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
export ANDROID_HOME="$SDK" ANDROID_SDK_ROOT="$SDK"

# 1. Outils Android (une seule fois)
if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
  echo "== Téléchargement des outils Android"
  mkdir -p "$SDK/cmdline-tools" && cd /tmp
  curl -sSLo cmdline.zip https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
  rm -rf cmdline-tools && unzip -q cmdline.zip && rm -rf "$SDK/cmdline-tools/latest" && mv cmdline-tools "$SDK/cmdline-tools/latest"
fi
if [ ! -d "$SDK/platforms/android-34" ] || [ ! -d "$SDK/build-tools/34.0.0" ]; then
  echo "== Installation de la plateforme Android 34"
  "$SDK/cmdline-tools/latest/bin/sdkmanager" --install "platforms;android-34" "build-tools;34.0.0" "platform-tools" > /tmp/sdk.log
fi

# 2. Gradle (une seule fois)
if [ ! -x "$GRADLE" ]; then
  echo "== Téléchargement de Gradle $GRADLE_VERSION"
  cd /tmp && curl -sSLo gradle.zip "https://services.gradle.org/distributions/gradle-$GRADLE_VERSION-bin.zip"
  unzip -q -o gradle.zip -d "$HOME"
fi

# 3. Clé de signature (une seule fois, mot de passe aléatoire jamais affiché)
if [ ! -f "$KEYS/keystore.properties" ]; then
  echo "== Création de la clé de signature Kuvam"
  mkdir -p "$KEYS" && chmod 700 "$KEYS"
  PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 28)"
  "$JAVA_HOME/bin/keytool" -genkeypair -v -keystore "$KEYS/kuvam-android.jks" -alias kuvam -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$PASS" -keypass "$PASS" -dname "CN=Kuvam Decorations, O=Kuvam, L=Blida, C=DZ" > /dev/null 2>&1
  printf 'storeFile=%s\nstorePassword=%s\nkeyAlias=kuvam\nkeyPassword=%s\n' "$KEYS/kuvam-android.jks" "$PASS" "$PASS" > "$KEYS/keystore.properties"
  chmod 600 "$KEYS"/*
  unset PASS
fi

# 4. Compilation
echo "== Compilation des APK"
cd "$HERE"
"$GRADLE" --no-daemon -q assemblePatronRelease assembleAtelierRelease

# 5. Vérification de la signature et copie sur le site
APKS="$HERE/app/build/outputs/apk"
"$SDK/build-tools/34.0.0/apksigner" verify "$APKS/patron/release/app-patron-release.apk"
"$SDK/build-tools/34.0.0/apksigner" verify "$APKS/atelier/release/app-atelier-release.apk"
mkdir -p "$SITE/public/apk" "$SITE/public/.well-known"
cp "$APKS/patron/release/app-patron-release.apk" "$SITE/public/apk/kuvam-patron.apk"
cp "$APKS/atelier/release/app-atelier-release.apk" "$SITE/public/apk/kuvam-atelier.apk"

# 6. Lien de confiance site <-> applis (plein écran sans barre d'adresse)
FP="$(. "$KEYS/keystore.properties"; "$JAVA_HOME/bin/keytool" -list -v -keystore "$storeFile" -alias kuvam -storepass "$storePassword" | sed -n 's/.*SHA256: *//p' | head -1)"
cat > "$SITE/public/.well-known/assetlinks.json" <<JSON
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": { "namespace": "android_app", "package_name": "dz.kuvam.patron", "sha256_cert_fingerprints": ["$FP"] }
  },
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": { "namespace": "android_app", "package_name": "dz.kuvam.atelier", "sha256_cert_fingerprints": ["$FP"] }
  }
]
JSON
ls -l "$SITE/public/apk/"
echo "Empreinte de la clé : $FP"
echo "APK-FINI"
