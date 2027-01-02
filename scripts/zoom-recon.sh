#!/usr/bin/env bash
# استطلاع الزوم: من ملء الشاشة لقائمة الإعدادات وورقة المقاس.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; }
adb wait-for-device
adb shell wm size 1080x2340 > /dev/null 2>&1 || fail "wm size"
adb shell wm density 440 > /dev/null 2>&1 || fail "wm density"
adb uninstall "$PKG" > /dev/null 2>&1 || true
if [ -f /tmp/sabil.apk ]; then adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"; else fail "no apk"; fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
sleep 2
adb shell am start -W -n "$PKG/.MainActivity" -e sabilQuery 'tab=mushaf&page=446&full=1' > /dev/null 2>&1 || fail "start"
sleep 12; shot "10-full.png"
adb shell input tap 81 67 > /dev/null 2>&1 || true      # ⋮
sleep 4; shot "11-menu.png"
adb shell input tap 540 700 > /dev/null 2>&1 || true    # أول عنصر في القائمة (تقدير)
sleep 4; shot "12-after-item.png"
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
