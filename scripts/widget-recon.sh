#!/usr/bin/env bash
# استطلاع الويدجت على اللانشر: بنوصل لشاشة الودجات ونصوّر كل خطوة عشان نعرف
# الإحداثيات الحقيقية على الإيميوليتور (Pixel 5, API 34).
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
shot() { adb exec-out screencap -p > "$1" || fail "screenshot $1"; }
adb wait-for-device
adb shell wm size 1080x2340 > /dev/null 2>&1 || fail "wm size"
adb shell wm density 440 > /dev/null 2>&1 || fail "wm density"
adb shell settings put secure user_setup_complete 1 > /dev/null 2>&1 || true
adb shell settings put global device_provisioned 1 > /dev/null 2>&1 || true
adb uninstall "$PKG" > /dev/null 2>&1 || true
if [ -f /tmp/sabil.apk ]; then adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"; else fail "no apk"; fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
sleep 2
# نفتح التطبيق مرة عشان الويدجت يبقى عنده بيانات
adb shell am start -W -n "$PKG/.MainActivity" > /dev/null 2>&1 || fail "start"
sleep 12
shot "01-app.png"
adb shell input keyevent KEYCODE_HOME > /dev/null 2>&1 || fail "home"
sleep 4; shot "02-home.png"
# الضغط المطوّل على وسط الشاشة
adb shell input swipe 540 1200 540 1200 1000 > /dev/null 2>&1 || true
sleep 4; shot "03-longpress.png"
# دوس على «الودجات» (أول تقدير: تحت في القائمة)
adb shell input tap 540 1900 > /dev/null 2>&1 || true
sleep 4; shot "04-widgets.png"
# دور على Sabil في القائمة
adb shell input swipe 540 1800 540 600 400 > /dev/null 2>&1 || true
sleep 3; shot "05-scrolled.png"
adb shell dumpsys appwidget > 06-appwidget.txt 2>&1 || true
grep -E "provider|app.sabil" 06-appwidget.txt | head -20
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
