#!/usr/bin/env bash
# مقارنة ساعة المدينة مع ساعة الجهاز: نفس شاشة صلاتي تحت توقيتين مختلفين.
# بيتطلب root على المحاكي لتغيير persist.sys.timezone، ولو ماقدرش يغيّره بيفشل
# بوضوح بدل ما يقارن صورتين متطابقتين ويقول تمام.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; echo "shot $1"; }
open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 1
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true
  echo "opened $1"
}
settz() { # $1 = zone
  adb shell setprop persist.sys.timezone "$1" > /dev/null 2>&1 || true
  sleep 2
  local now
  now="$(adb shell getprop persist.sys.timezone | tr -d '\r')"
  echo "requested $1 -> device says $now"
  [ "$now" = "$1" ] || fail "device timezone did not change to $1 (still $now)"
}

adb wait-for-device
adb root > /dev/null 2>&1 || true
sleep 3
adb wait-for-device
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell settings put global auto_time_zone 0 > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName|versionCode' | head -2 | tee 02-version.txt

echo "== UTC =="
settz Etc/UTC
open "tab=salati"; sleep 18
shot 10-utc.png
adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
adb shell cat /sdcard/ui.xml > ui-utc.xml 2>/dev/null || true
grep -o 'text="[^"]*"' ui-utc.xml 2>/dev/null | sed 's/text="//;s/"$//' > 10-utc.txt || true

echo "== Asia/Tokyo =="
settz Asia/Tokyo
open "tab=salati"; sleep 18
shot 11-tokyo.png
adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
adb shell cat /sdcard/ui.xml > ui-tokyo.xml 2>/dev/null || true
grep -o 'text="[^"]*"' ui-tokyo.xml 2>/dev/null | sed 's/text="//;s/"$//' > 11-tokyo.txt || true

echo "== القاهرة (مرجع) =="
settz Africa/Cairo
open "tab=salati"; sleep 18
shot 12-cairo.png
adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
adb shell cat /sdcard/ui.xml > ui-cairo.xml 2>/dev/null || true
grep -o 'text="[^"]*"' ui-cairo.xml 2>/dev/null | sed 's/text="//;s/"$//' > 12-cairo.txt || true
settz Etc/UTC

nextline() { # $1 = text file
  grep -n -A3 "الصلاة القادمة" "$1" 2>/dev/null | tr '\n' ' ' | sed 's/  */ /g'
}
{
  echo "-- UTC: $(nextline 10-utc.txt)"
  echo "-- Tokyo: $(nextline 11-tokyo.txt)"
  echo "-- Cairo: $(nextline 12-cairo.txt)"
} | tee 20-compare.txt

echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps passed"
exit 0
