#!/usr/bin/env bash
# فحص التخطيط الحقيقي على الجهاز: بيقرأ مقاسات الصفحتين من داخل الـWebView
# عن طريق CDP، بدل التخمين من الـCSS.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; }
adb wait-for-device
adb shell wm size 2340x1080 > /dev/null 2>&1 || fail "wm size"
adb shell wm density 420 > /dev/null 2>&1 || fail "wm density"
adb shell settings put system accelerometer_rotation 0 > /dev/null 2>&1 || true
adb uninstall "$PKG" > /dev/null 2>&1 || true
if [ -f /tmp/sabil.apk ]; then adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"; else fail "no apk"; fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
sleep 2
adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
sleep 0.5
adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery 'tab=mushaf&page=446&full=1'" > /dev/null 2>&1 || true
sleep 10
shot "00-single.png"
adb shell input tap 760 320 > /dev/null 2>&1 || true
sleep 8
shot "a-spread.png"
SOCK=$(adb shell cat /proc/net/unix | grep -o 'webview_devtools_remote_[0-9]*' | head -1 | tr -d '\r')
echo "socket=$SOCK" | tee 03-cdp.txt
if [ -n "$SOCK" ]; then
  adb forward tcp:9222 "localabstract:$SOCK" > /dev/null 2>&1 || fail "adb forward"
  sleep 1
  curl -s http://127.0.0.1:9222/json > 04-targets.json || fail "cdp json"
  WS=$(python3 -c "import json,sys;d=json.load(open('04-targets.json'));print(next((t['webSocketDebuggerUrl'] for t in d if t.get('type')=='page'),''))" 2>/dev/null)
  echo "ws=$WS" | tee -a 03-cdp.txt
  if [ -n "$WS" ]; then
    node scripts/cdp-dump.mjs "$WS" scripts/layout-expr.js > 05-layout.txt 2> 05-layout-err.txt || fail "cdp evaluate"
    cat 05-layout.txt
  else
    fail "no ws target"
  fi
else
  fail "no devtools socket"
fi
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
