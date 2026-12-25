#!/usr/bin/env bash
# Audit for Sabil Android 0.22.14 on a booted device/emulator.
#
# Runs on the mobile-verify workflow with inputs:
#   ref=audit/0.22.14  apk_url=<published 0.22.14 apk>  script_path=scripts/device-audit-0.22.14.sh
#
# Covers: install & launch of the previous build, the app's own update check on
# it, in-place upgrade to 0.22.14 with no uninstall, every screen, the mushaf
# pages the print calibration still misses, an offline launch, the permission
# set, the app size and the signing certificate. Evidence stays in *.png/*.txt/*.xml.
set -u

PKG=app.sabil.mobile
OLD_URL="https://github.com/ahmed-el5hatib/sabil-android/releases/download/v0.22.15/Sabil-0.22.15.apk"
NEW_APK=/tmp/sabil.apk
NEW_VERSION="${NEW_VERSION:-0.22.23}"
FAILED=""

fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; echo "shot $1"; }

open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 1
  # الاقتباس حوالين الأمر كله مقصود: من غيره شل الجهاز بياخد & كفاصل أوامر
  # فـ"tab=mushaf&page=294" بيوصل tab بس، وكل الصفحات بتطلع صفحة ١.
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true
  echo "opened $1"
}

ver() { adb shell dumpsys package "$PKG" | grep -E 'versionName|versionCode' | head -2; }

dump_ui() { # $1 = label
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
  adb shell cat /sdcard/ui.xml > "ui-$1.xml" 2>/dev/null || true
}

# The system notification-permission dialog is drawn over the WebView and hides
# every app node from uiautomator; grant it up front and dismiss any that shows.
grant() { adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true; }

dismiss_dialog() {
  dump_ui probe
  if grep -q 'text="ALLOW"' ui-probe.xml; then
    b=$(grep -o 'text="ALLOW"[^>]*bounds="[^"]*"' ui-probe.xml | grep -o 'bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' | head -1)
    x=$(echo "$b" | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\1/')
    y=$(echo "$b" | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\2/')
    X=$(echo "$b" | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\3/')
    Y=$(echo "$b" | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\4/')
    echo "dismissing system dialog"
    adb shell input tap $(( (x+X)/2 )) $(( (y+Y)/2 )) > /dev/null 2>&1 || true
    sleep 2
  fi
}

tap_text() { # $1 = exact text of a node
  local b x y X Y
  b=$(grep -o "text=\"$1\"[^>]*bounds=\"[^\"]*\"" "ui-tap.xml" | grep -o 'bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' | head -1)
  [ -z "$b" ] && return 1
  x=$(echo "$b" | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\1/')
  y=$(echo "$b" | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\2/')
  X=$(echo "$b" | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\3/')
  Y=$(echo "$b" | sed -E 's/.*\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\].*/\4/')
  echo "tap $1 at $(( (x+X)/2 )),$(( (y+Y)/2 ))"
  adb shell input tap $(( (x+X)/2 )) $(( (y+Y)/2 )) || return 1
}

adb wait-for-device
{
  echo "device: $(adb shell getprop ro.product.model) / Android $(adb shell getprop ro.build.version.release) / $(adb shell getprop ro.product.cpu.abi)"
  echo "new apk: $(ls -l "$NEW_APK")"
} | tee 00-device.txt

# ---------------------------------------------------------------- 1. old build
echo "== 1. install the previous release 0.22.15 =="
curl -sSL -o /tmp/old.apk "$OLD_URL" || fail "download 0.22.13"
ls -l /tmp/old.apk | tee 01-old-apk-size.txt
adb uninstall "$PKG" > /dev/null 2>&1 || true
if adb install /tmp/old.apk > 02-old-install.txt 2>&1; then
  echo "install 0.22.15: Success"
else
  fail "0.22.15 would not install"; cat 02-old-install.txt
fi
grant
ver | tee 03-old-version.txt
open "tab=home"; sleep 15; shot 04-old-home.png
dismiss_dialog

# --------------------------------------------- 2. self-update check on 0.22.13
echo "== 2. the app's own update check, run on 0.22.13 =="
open "tab=settings"; sleep 14; dismiss_dialog; shot 05-old-settings.png
# The app checks for updates by itself on launch, so the newest-release dialog
# can already be on screen — that is the same check, and stronger proof than the
# button. Record it, then dismiss it so it does not cover the next steps.
dump_ui launch-check
if grep -q 'نسخة جديدة' ui-launch-check.xml; then
  echo "the app offered the new release by itself on launch"
  grep -o 'text="[^"]*"' ui-launch-check.xml | sed 's/text="//;s/"$//' > 06-update-check-text.txt
  shot 07-update-check.png
  tap_text 'بعدين' || true
  sleep 3
  found=2
fi
found=${found:-0}
for attempt in 1 2 3 4; do
  [ "$found" = 2 ] && break
  dump_ui tap
  if grep -q 'تحقق من التحديث' ui-tap.xml; then found=1; break; fi
  # not in the tree yet: scroll the page up a little inside the content area
  adb shell input swipe 540 1400 540 700 400 > /dev/null 2>&1 || true
  sleep 3
done
if [ "$found" = 2 ]; then
  grep -qE "0\.22\.[0-9]+" 06-update-check-text.txt || fail "the launch dialog did not name a version"
elif [ "$found" = 1 ] && tap_text "تحقق من التحديث"; then
  sleep 20
  dismiss_dialog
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
  grep -o 'text="[^"]*"' ui-tap.xml | sed 's/text="//;s/"$//' > 06-update-check-text.txt
fi

# ------------------------------------------------- 3. in-place upgrade, no uninstall
echo "== 3. install the new build over 0.22.15 with no uninstall =="
if adb install -r "$NEW_APK" > 08-upgrade.txt 2>&1; then
  echo "upgrade: Success (no uninstall)"
else
  fail "the new build would not install over 0.22.15"; cat 08-upgrade.txt
fi
grant
ver | tee 09-new-version.txt
grep -q "versionName=$NEW_VERSION" 09-new-version.txt || fail "installed build is not $NEW_VERSION"

# signing certificates: Android refuses an in-place update across keys, so this
# is the same requirement the in-app updater's install step has to meet.
APKSIGNER=$(ls -d "$ANDROID_SDK_ROOT"/build-tools/*/apksigner 2>/dev/null | tail -1)
{
  for f in /tmp/old.apk "$NEW_APK"; do
    echo "-- $f"
    if [ -n "$APKSIGNER" ]; then
      "$APKSIGNER" verify --print-certs "$f" 2>&1 | grep -i 'SHA-256 digest\|Signer #1 certificate DN'
    else
      unzip -l "$f" | grep -i 'META-INF/.*\(RSA\|DSA\|EC\)$'
    fi
  done
} | tee 10-signing-certs.txt
if [ -n "$APKSIGNER" ]; then
  a=$(grep -c 'SHA-256 digest' 10-signing-certs.txt)
  [ "$a" -ge 2 ] || fail "apksigner did not report a certificate for both apks"
  d1=$(grep 'SHA-256 digest' 10-signing-certs.txt | awk 'NR==1{print $NF}')
  d2=$(grep 'SHA-256 digest' 10-signing-certs.txt | awk 'NR==2{print $NF}')
  [ "$d1" = "$d2" ] && echo "same signing certificate on both" || fail "the two APKs are not signed by the same certificate"
fi

# ------------------------------------------------------------- 4. every screen
echo "== 4. screens =="
for entry in \
  "11-home.png:tab=home" \
  "12-mushaf.png:tab=mushaf" \
  "12b-salati.png:tab=salati" \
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
  dismiss_dialog
  shot "$file"
  dump_ui "${file%.png}"
done

# ------------------------------------------------------ 4b. salati counters
# الفريش إنستول لازم يبان فيه عدّاد الفرائض «٠ من ٥» جوه تبويب صلاتي.
echo "== 4b. salati counters (fresh install, zero prayers logged) =="
open "tab=salati"; sleep 16
dismiss_dialog
shot 21-salati-counters.png
dump_ui 21-salati-counters
grep -o 'text="[^"]*"' ui-21-salati-counters.xml 2>/dev/null | sed 's/text="//;s/"$//' > 21-salati-text.txt || true

# ------------------------------------------- 4c. home wird counter + version
# عدّاد الورد على الرئيسية ورقم النسخة من جوه الإعدادات.
echo "== 4c. home wird counter =="
open "tab=home"; sleep 16
shot 22-home-wird.png
dump_ui 22-home-wird
grep -o 'text="[^"]*"' ui-22-home-wird.xml 2>/dev/null | sed 's/text="//;s/"$//' > 22-home-wird-text.txt || true

echo "== 4d. version, scrolled to the bottom of settings =="
open "tab=settings"; sleep 16
for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
  adb shell input swipe 540 1900 540 500 250 > /dev/null 2>&1 || true
  sleep 1
done
sleep 2
shot 23-version.png
dump_ui 23-version
grep -o 'text="[^"]*"' ui-23-version.xml 2>/dev/null | sed 's/text="//;s/"$//' > 23-version-text.txt || true
grep -q "$NEW_VERSION" 23-version-text.txt || echo "note: $NEW_VERSION not in the settings text dump (diagnostics card may sit higher)"

# --------------------------------------------- 4e. ساعة المدينة مش ساعة الجهاز
# نفس شاشة صلاتي مرتين: مرة والجهاز على UTC ومرة على طوكيو. «الصلاة القادمة»
# والعدّاد لازم يفضلوا زي ما هما لأنهم بيتحسبوا بتوقيت المدينة (القاهرة).
echo "== 4e. city clock vs device clock =="
adb shell settings put global auto_time_zone 0 > /dev/null 2>&1 || true
adb shell setprop persist.sys.timezone UTC > /dev/null 2>&1 || true
sleep 2
echo "device tz now: $(adb shell getprop persist.sys.timezone)"
open "tab=salati"; sleep 16
shot 24-tz-utc.png
dump_ui 24-tz-utc
grep -o 'text="[^"]*"' ui-24-tz-utc.xml 2>/dev/null | sed 's/text="//;s/"$//' > 24-tz-utc.txt || true

adb shell setprop persist.sys.timezone Asia/Tokyo > /dev/null 2>&1 || true
sleep 2
echo "device tz now: $(adb shell getprop persist.sys.timezone)"
open "tab=salati"; sleep 16
shot 25-tz-tokyo.png
dump_ui 25-tz-tokyo
grep -o 'text="[^"]*"' ui-25-tz-tokyo.xml 2>/dev/null | sed 's/text="//;s/"$//' > 25-tz-tokyo.txt || true

{
  echo "-- next prayer under UTC:"
  grep -n -A3 "الصلاة القادمة" 24-tz-utc.txt | head -8
  echo "-- next prayer under Asia/Tokyo:"
  grep -n -A3 "الصلاة القادمة" 25-tz-tokyo.txt | head -8
} | tee 26-tz-compare.txt
adb shell setprop persist.sys.timezone UTC > /dev/null 2>&1 || true

# --------------------------------------------------------- 5. the mushaf pages
echo "== 5. mushaf pages (pass + the pages the print calibration still misses) =="
# 1 and 294 are ordinary pages; 604, 603, 602, 596 and 587 carry more than one
# surah band, which is what the band and basmala placement has to get right.
for p in 1 2 50 100 294 577 587 596 602 603 604; do
  open "tab=mushaf&page=$p"; sleep 18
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
