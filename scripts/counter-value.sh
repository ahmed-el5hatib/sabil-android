#!/usr/bin/env bash
# قيمة عدّاد «قرأت اليوم» قبل وبعد نص ليل المدينة (القاهرة)، مقروءة كنص من
# الهيدر عن طريق CDP مش من صورة.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; }
open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 0.5
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true
}
setclock() {
  adb shell "date $1" > /dev/null 2>&1 || fail "date $1"
  adb shell am broadcast -a android.intent.action.TIME_SET > /dev/null 2>&1 || true
  sleep 1
  adb shell date | tee -a 01-clock.txt
}
cdp() {
  SOCK=$(adb shell cat /proc/net/unix | grep -o 'webview_devtools_remote_[0-9]*' | head -1 | tr -d '\r')
  [ -n "$SOCK" ] || { echo "no socket"; return 1; }
  adb forward tcp:9222 "localabstract:$SOCK" > /dev/null 2>&1
  sleep 1
  curl -s http://127.0.0.1:9222/json > targets.json || return 1
  WS=$(python3 -c "import json;d=json.load(open('targets.json'));print(next((t['webSocketDebuggerUrl'] for t in d if t.get('type')=='page'),''))")
  [ -n "$WS" ] || { echo "no ws"; return 1; }
  node scripts/cdp-dump.mjs "$WS" scripts/counter-expr.js
}
adb wait-for-device
adb root > /dev/null 2>&1 || true
sleep 2
adb wait-for-device
adb shell settings put global auto_time 0 > /dev/null 2>&1 || fail "auto_time"
adb shell settings put global auto_time_zone 0 > /dev/null 2>&1 || true
adb shell setprop persist.sys.timezone UTC > /dev/null 2>&1 || fail "tz UTC"
adb shell am broadcast -a android.intent.action.TIMEZONE_CHANGED --es time-zone UTC > /dev/null 2>&1 || true
adb shell wm size 1080x2340 > /dev/null 2>&1 || fail "wm size"
adb shell wm density 420 > /dev/null 2>&1 || fail "wm density"
sleep 1
adb uninstall "$PKG" > /dev/null 2>&1 || true
if [ -f /tmp/sabil.apk ]; then adb install -r /tmp/sabil.apk > 02-install.txt 2>&1 || fail "install"; else fail "no apk"; fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 03-version.txt
sleep 2

# أ) ٢٣:٥٨ القاهرة = ٢١:٥٨ UTC — قبل نص الليل
setclock "123121582026.00"
open "tab=mushaf&page=447&full=0"; sleep 18
adb shell dumpsys window | grep -q "mCurrentFocus.*$PKG" || fail "app not in front A"
shot "a-before.png"
cdp > 04-before.txt 2>&1 || fail "cdp before"
cat 04-before.txt

# ب) ٠٠:٠٢ القاهرة = ٢٢:٠٢ UTC — بعد نص الليل
setclock "010100022027.00"
open "tab=mushaf&page=448&full=0"; sleep 18
adb shell dumpsys window | grep -q "mCurrentFocus.*$PKG" || fail "app not in front B"
shot "b-after.png"
cdp > 05-after.txt 2>&1 || fail "cdp after"
cat 05-after.txt

echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
