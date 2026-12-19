#!/usr/bin/env bash
# Builds the Sabil APK without Gradle.
#
# Supports both standard Android SDK layout ($SDK/build-tools/<ver> + $SDK/platforms/android-<api>)
# and the compact flat CI layout ($SDK/android-* + $SDK/android-<api>).
# Always verifies the synced single-source core before building.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
MOBILE="$(cd "$HERE/.." && pwd)"
ROOT="$(cd "$MOBILE/.." && pwd)"
APP="$HERE/app"
BUILD="$HERE/build"
OUT="$HERE/dist"
BT_VERSION="${BT_VERSION:-35.0.0}"
PLATFORM_API="${PLATFORM_API:-35}"

SKIP_WEB=0
for arg in "$@"; do
  case "$arg" in
    --skip-web) SKIP_WEB=1 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

VERSION_NAME="${SABIL_VERSION_NAME:-$(node -p "require('$MOBILE/package.json').version")}"
VERSION_CODE="${SABIL_VERSION_CODE:-$(node -p "const v='$VERSION_NAME'.split('.').map(n=>parseInt(n,10)||0); v[0]*10000+v[1]*100+v[2]")}"

# Locate JDK
JAVA_BIN="${JAVA_HOME:+$JAVA_HOME/bin}"
if [ -z "$JAVA_BIN" ] || [ ! -x "$JAVA_BIN/javac" ]; then
  for candidate in /tmp/jdk/bin "$HOME/jdk/bin"; do
    if [ -x "$candidate/javac" ]; then JAVA_BIN="$candidate"; break; fi
  done
fi
if [ -z "$JAVA_BIN" ] || [ ! -x "$JAVA_BIN/javac" ]; then
  if command -v javac >/dev/null 2>&1; then
    JAVA_BIN="$(dirname "$(command -v javac)")"
  else
    echo "no JDK found: set JAVA_HOME to a JDK 17+ install" >&2
    exit 1
  fi
fi
export PATH="$JAVA_BIN:$PATH"
echo "== jdk         $JAVA_BIN"

# ---------------------------------------------------------------- toolchain

find_platform_jar() {
  local sdk="$1"
  if [ -f "$sdk/platforms/android-$PLATFORM_API/android.jar" ]; then
    echo "$sdk/platforms/android-$PLATFORM_API/android.jar"; return 0
  fi
  if [ -f "$sdk/android-$PLATFORM_API/android.jar" ]; then
    echo "$sdk/android-$PLATFORM_API/android.jar"; return 0
  fi
  return 1
}

find_build_tools() {
  local sdk="$1"
  local found=""
  if [ -d "$sdk/build-tools" ]; then
    for d in "$sdk"/build-tools/*; do
      if [ -x "$d/aapt2" ] || [ -x "$d/aapt2.exe" ]; then found="$d"; fi
    done
  fi
  if [ -z "$found" ]; then
    for d in "$sdk"/android-*; do
      if [ -x "$d/aapt2" ] || [ -x "$d/aapt2.exe" ]; then found="$d"; fi
    done
  fi
  [ -n "$found" ] && echo "$found"
}

have_sdk() {
  [ -n "${1:-}" ] && [ -d "$1" ] || return 1
  find_platform_jar "$1" >/dev/null 2>&1 || return 1
  [ -n "$(find_build_tools "$1")" ] || return 1
}

fetch_sdk() {
  echo "== downloading build-tools $BT_VERSION and platform $PLATFORM_API into $1"
  mkdir -p "$1"
  curl -sL -o "$1/bt.zip" "https://dl.google.com/android/repository/build-tools_r${BT_VERSION%%.*}-linux.zip"
  curl -sL -o "$1/pf.zip" "https://dl.google.com/android/repository/platform-${PLATFORM_API}_r01.zip"
  (cd "$1" && unzip -q -o bt.zip && unzip -q -o pf.zip && rm -f bt.zip pf.zip)
}

SDK=""
for candidate in "${ANDROID_SDK_ROOT:-}" "${ANDROID_HOME:-}" /tmp/android-sdk "$HOME/android-sdk"; do
  if have_sdk "$candidate"; then SDK="$candidate"; break; fi
done
if [ -z "$SDK" ]; then
  SDK="$HOME/android-sdk"
  fetch_sdk "$SDK"
  if ! have_sdk "$SDK"; then
    echo "could not prepare an Android SDK at $SDK" >&2
    exit 1
  fi
fi

BT="$(find_build_tools "$SDK")"
ANDROID_JAR="$(find_platform_jar "$SDK")"
echo "== build-tools $BT"
echo "== android.jar $ANDROID_JAR"

# ------------------------------------------------------------------- web app

if [ "$SKIP_WEB" -eq 0 ]; then
  echo "== sync & verify single-source core"
  if [ ! -d "$ROOT/core" ]; then
    node "$ROOT/scripts/sync-core.mjs"
  else
    node "$ROOT/scripts/sync-core.mjs" --check
  fi
  echo "== web bundle"
  cd "$MOBILE"
  if [ ! -d node_modules ]; then npm ci --no-audit --no-fund || npm install --no-audit --no-fund; fi
  npx vite build
fi
if [ ! -f "$APP/src/main/assets/www/index.html" ]; then
  echo "no web bundle at $APP/src/main/assets/www — run without --skip-web" >&2
  exit 1
fi
# The five named muezzin recordings the shared core ships; the old three
# (makkah/madinah/calm) were replaced upstream in the core at v0.41.0.
# takbir.mp3 اتشال من الكور (بلا مصدر ولا صاحب) — شوف NOTICE
for voice in rais zaubaidi basrawi khouj; do
  if [ ! -f "$APP/src/main/assets/www/assets/$voice.mp3" ]; then
    echo "missing bundled adhan asset $voice.mp3 in $APP/src/main/assets/www/assets" >&2
    exit 1
  fi
done

# ---------------------------------------------------------------------- java

rm -rf "$BUILD"
mkdir -p "$BUILD/classes" "$BUILD/dex" "$BUILD/gen" "$OUT"

echo "== javac"
find "$APP/src/main/java" -name '*.java' > "$BUILD/sources.txt"
"$JAVA_BIN/javac" -source 8 -target 8 -nowarn -encoding UTF-8 \
  -bootclasspath "$ANDROID_JAR" -classpath "$ANDROID_JAR" \
  -d "$BUILD/classes" @"$BUILD/sources.txt"

echo "== d8"
find "$BUILD/classes" -name '*.class' > "$BUILD/classes.txt"
"$BT/d8" --lib "$ANDROID_JAR" --min-api 24 --output "$BUILD/dex" @"$BUILD/classes.txt"

# ---------------------------------------------------------------- resources

echo "== aapt2"
"$BT/aapt2" compile --dir "$APP/src/main/res" -o "$BUILD/res.zip"
"$BT/aapt2" link \
  -o "$BUILD/base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$APP/src/main/AndroidManifest.xml" \
  -R "$BUILD/res.zip" \
  --java "$BUILD/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 34 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  --auto-add-overlay

(cd "$BUILD/dex" && zip -q "$BUILD/base.apk" classes.dex)
(cd "$APP/src/main" && zip -qr "$BUILD/base.apk" assets)

"$BT/zipalign" -f -p 4 "$BUILD/base.apk" "$BUILD/aligned.apk"

# -------------------------------------------------------------------- sign

KEY_ALIAS="${SABIL_KEY_ALIAS:-sabil}"
KEYSTORE="${SABIL_KEYSTORE:-$HERE/keystore/sabil.jks}"
KEYSTORE_PASSWORD="${SABIL_KEYSTORE_PASSWORD:-}"

if [ -z "$KEYSTORE_PASSWORD" ] || [ ! -f "$KEYSTORE" ]; then
  KEYSTORE="$HERE/keystore/sabil-debug.jks"
  if [ "${SABIL_ALLOW_THROWAWAY:-0}" != "1" ]; then
    echo "خطأ: مفيش مفتاح توقيع حقيقي (SABIL_KEYSTORE / SABIL_KEYSTORE_PASSWORD)." >&2
    echo "التوقيع بمفتاح مؤقت بيمنع التحديث (Updater بيرفض توقيع مختلف)." >&2
    echo "لو ده بناء فحص جهاز بس: SABIL_ALLOW_THROWAWAY=1" >&2
    exit 1
  fi
  KEYSTORE_PASSWORD="android"
  if [ ! -f "$KEYSTORE" ]; then
    mkdir -p "$(dirname "$KEYSTORE")"
    "$JAVA_BIN/keytool" -genkeypair -keystore "$KEYSTORE" -alias "$KEY_ALIAS" -keyalg RSA \
      -keysize 2048 -validity 10000 -storepass "$KEYSTORE_PASSWORD" -keypass "$KEYSTORE_PASSWORD" \
      -dname "CN=Sabil Debug, O=Sabil, C=EG" >/dev/null 2>&1
  fi
  echo "== signing with throwaway debug key (set SABIL_KEYSTORE and SABIL_KEYSTORE_PASSWORD for a release)"
else
  echo "== signing with $KEYSTORE"
fi

APK="$OUT/Sabil-$VERSION_NAME.apk"
echo "== sign"
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KEYSTORE_PASSWORD" --key-pass "pass:$KEYSTORE_PASSWORD" \
  --min-sdk-version 24 --out "$APK" "$BUILD/aligned.apk"
"$BT/apksigner" verify --min-sdk-version 24 "$APK"

echo
echo "== $APK"
ls -la "$APK"
"$BT/aapt2" dump badging "$APK" | grep -E "^package|^launchable-activity|^sdkVersion|^targetSdkVersion|^application-label|^uses-permission" || true
