#!/usr/bin/env bash
# تثبيت ويدجت صبل على شاشة الجهاز من حوار النظام (requestPinAppWidget)، وبعدين
# لقطة للشاشة الرئيسية عشان نشوف الويدجت وهو شغال.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; }
adb wait-for-device
adb shell wm size 1080x2340 > /dev/null 2>&1 || fail "wm size"
adb shell wm density 440 > /dev/null 2>&1 || fail "wm density"
adb shell settings put global auto_time 0 > /dev/null 2>&1 || true
adb shell setprop persist.sys.timezone Africa/Cairo > /dev/null 2>&1 || true
adb shell am broadcast -a android.intent.action.TIMEZONE_CHANGED --es time-zone Africa/Cairo > /dev/null 2>&1 || true
adb uninstall "$PKG" > /dev/null 2>&1 || true
if [ -f /tmp/sabil.apk ]; then adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"; else fail "no apk"; fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
sleep 2
adb shell am start -W -n "$PKG/.MainActivity" > /dev/null 2>&1 || fail "start app"
sleep 18
shot "10-app.png"
adb shell am start -W -n "$PKG/.WidgetPreviewActivity" > 11-start.txt 2>&1 || fail "start preview"
sleep 8
shot "12-dialog.png"
adb shell input tap 779 2113 > /dev/null 2>&1 || fail "tap add"   # ADD TO HOME SCREEN
sleep 8
shot "13-after-add.png"
adb shell input keyevent KEYCODE_HOME > /dev/null 2>&1 || true
sleep 6
shot "14-home.png"
adb shell dumpsys appwidget > 15-appwidget.txt 2>&1 || true
sed -n "/^Widgets:/,\$p" 15-appwidget.txt | head -20
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
