#!/usr/bin/env bash
# Audit for Sabil Android 0.22.14 on a booted device/emulator.
#
# Runs on the mobile-verify workflow with inputs:
#   ref=audit/0.22.14  apk_url=<published 0.22.14 apk>  script_path=scripts/device-audit-0.22.14.sh
#
# Covers: install & launch of the previous build, the self-update check on it,
# in-place upgrade to 0.22.14 with no uninstall, every screen, the mushaf pages
# that the print calibration still fails, an offline launch, the permission set,
# the app size and the signing certificate. Evidence stays in *.png / *.txt / *.xml.
set -u

PKG=app.sabil.mobile
OLD_URL="https://github.com/ahmed-el5hatib/sabil-android/releases/download/v0.22.13/Sabil-0.22.13.apk"
NEW_APK=/tmp/sabil.apk
FAILED=""

fail() {
  echo "!! FAILED: $*"
  FAILED="$FAILED\n- $*"
}

shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; echo "shot $1"; }

open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 1
  adb shell am start -W -n "$PKG/.MainActivity" -e sabilQuery "$1" > /dev/null 2>&1 || true
  echo "opened $1"
}

ver() { adb shell dumpsys package "$PKG" | grep -E 'versionName|versionCode' | head -2; }

dump_ui() { # $1 = label
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
  adb shell cat /sdcard/ui.xml > "ui-$1.xml" 2>/dev/null || true
}

tap_text() { # $1 = exact text of a clickable node
  local b x1 y1 x2 y2
  b=$(grep -o "text=\"$1\"[^>]*bounds=\"[^\"]*\"" "ui-tap.xml" | grep -o 'bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' | head -1)
  if [ -z "$b" ]; then
    echo "!! node not found: $1"
    return 1
  fi
  x1=$(echo "$b" | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\1/')
  y1=$(echo "$b" | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\2/')
  x2=$(echo "$b" | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\3/')
  y2=$(echo "$b" | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\4/')
  echo "tap $1 at $(( (x1+x2)/2 )),$(( (y1+y2)/2 ))"
  adb shell input tap $(( (x1+x2)/2 )) $(( (y1+y2)/2 )) || return 1
}

adb wait-for-device
{
  echo "device: $(adb shell getprop ro.product.model) / Android $(adb shell getprop ro.build.version.release) / $(adb shell getprop ro.product.cpu.abi)"
  echo "new apk: $(ls -l "$NEW_APK")"
} | tee 00-device.txt

# ---------------------------------------------------------------- 1. old build
echo "== 1. install the previous release 0.22.13 =="
curl -sSL -o /tmp/old.apk "$OLD_URL" || fail "download 0.22.13"
ls -l /tmp/old.apk | tee 01-old-apk-size.txt
adb uninstall "$PKG" > /dev/null 2>&1 || true
if adb install /tmp/old.apk > 02-old-install.txt 2>&1; then
  echo "install 0.22.13: Success"
else
  fail "0.22.13 would not install"; cat 02-old-install.txt
fi
ver | tee 03-old-version.txt
open "tab=home"; sleep 15; shot 04-old-home.png

# --------------------------------------------- 2. self-update check on 0.22.13
echo "== 2. the app's own update check, run on 0.22.13 =="
open "tab=settings"; sleep 12; shot 05-old-settings.png
# the update card sits low on the settings page: scroll it into view first
for i in 1 2 3; do adb shell input swipe 540 1700 540 600 300 > /dev/null 2>&1; sleep 2; done
sleep 2; shot 05b-old-settings-scrolled.png
dump_ui tap
if tap_text "تحقق من التحديث"; then
  sleep 18
  dump_ui after-check
  grep -o 'text="[^"]*"' ui-after-check.xml | sed 's/text="//;s/"$//' > 06-update-check-text.txt
  shot 07-update-check.png
  if grep -q "0\.22\.14" 06-update-check-text.txt; then
    echo "update check on 0.22.13 offered 0.22.14"
  else
    fail "the 0.22.13 build did not offer 0.22.14 in its own update check"
  fi
else
  fail "could not find the update-check button on Settings"
fi

# ------------------------------------------------- 3. in-place upgrade, no uninstall
echo "== 3. install 0.22.14 over 0.22.13 with no uninstall =="
if adb install -r "$NEW_APK" > 08-upgrade.txt 2>&1; then
  echo "upgrade: Success (no uninstall)"
else
  fail "0.22.14 would not install over 0.22.13"; cat 08-upgrade.txt
fi
ver | tee 09-new-version.txt
grep -q 'versionName=0.22.14' 09-new-version.txt || fail "installed build is not 0.22.14"

# certificate of both apks: the updater installs the release asset, so the two
# must be signed by the same key or an in-place update is impossible
for f in /tmp/old.apk "$NEW_APK"; do
  unzip -p "$f" 'META-INF/*.RSA' 2>/dev/null | sha256sum | sed "s|-|$f|"
done | tee 10-signing-certs.txt
[ "$(awk 'NR==1{print $1}' 10-signing-certs.txt)" = "$(awk 'NR==2{print $1}' 10-signing-certs.txt)" ] \
  || fail "the two APKs are not signed by the same certificate"

# ------------------------------------------------------------- 4. every screen
echo "== 4. screens =="
for entry in \
  "11-home.png:tab=home" \
  "12-mushaf.png:tab=mushaf" \
  "13-lessons.png:tab=lessons" \
  "14-recitations.png:tab=recitations" \
  "15-wird.png:tab=wird" \
  "16-playlists.png:tab=playlists" \
  "17-khatma.png:tab=khatma" \
  "18-duas.png:tab=duas" \
  "19-downloads.png:tab=downloads" \
  "20-settings.png:tab=settings"
do
  file="${entry%%:*}"; query="${entry#*:}"
  open "$query"; sleep 14
  shot "$file"
  dump_ui "${file%.png}"
done

# --------------------------------------------------------- 5. the mushaf pages
echo "== 5. mushaf pages (pass + the pages the print calibration still misses) =="
for p in 1 2 50 294 299 388 587 604; do
  open "tab=mushaf&page=$p"; sleep 16
  shot "30-mushaf-page-$p.png"
done

# ------------------------------------------------------------------- 6. offline
echo "== 6. offline open =="
adb shell cmd connectivity airplane-mode enable > /dev/null 2>&1 || adb shell settings put global airplane_mode_on 1
adb shell svc wifi disable > /dev/null 2>&1 || true
adb shell svc data disable > /dev/null 2>&1 || true
sleep 3
adb shell ping -c 1 -W 2 8.8.8.8 > 40-offline-ping.txt 2>&1 || true
open "tab=home"; sleep 18; shot 41-offline-home.png
open "tab=lessons"; sleep 15; shot 42-offline-lessons.png
open "tab=mushaf&page=1"; sleep 18; shot 43-offline-mushaf-page-1.png
adb shell cmd connectivity airplane-mode disable > /dev/null 2>&1 || adb shell settings put global airplane_mode_on 0
adb shell svc wifi enable > /dev/null 2>&1 || true

# --------------------------------------------------------------- 7. permissions
echo "== 7. permissions =="
adb shell dumpsys package "$PKG" | sed -n '/requested permissions:/,/install permissions:/p' > 50-requested-permissions.txt
adb shell dumpsys package "$PKG" | sed -n '/runtime permissions:/,/^$/p' > 51-runtime-permissions.txt
adb shell dumpsys package "$PKG" | grep -E 'firstInstallTime|lastUpdateTime|codePath|dataDir' > 52-install-info.txt

# --------------------------------------------------------------- 8. app size
echo "== 8. size =="
{
  echo "apk bytes: $(stat -c %s "$NEW_APK")"
  adb shell du -sk "/data/app/$(adb shell pm path "$PKG" | head -1 | sed 's/package://;s|/base.apk||;s|^/data/app/||')" 2>/dev/null || true
} > 60-size.txt

# ----------------------------------------------------------------- 9. logcat
adb logcat -d > logcat.txt || true
grep -iE "AndroidRuntime|FATAL|ERR_|crash" logcat.txt | tail -100 > 70-errors.txt || true

echo "== summary =="
cat 09-new-version.txt
if [ -n "$FAILED" ]; then
  printf "FAILURES:%b\n" "$FAILED" | tee 99-failures.txt
  exit 1
fi
echo "all audit steps passed" | tee 99-failures.txt
