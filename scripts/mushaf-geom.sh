#!/usr/bin/env bash
# هندسة الصفحة بعد توسيع الإطار: صفحتين متقابلتين، تكبير، ولمسة التحديد.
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
adb wait-for-device
adb shell wm size 1080x2340 > /dev/null 2>&1 || fail "wm size"
adb shell wm density 420 > /dev/null 2>&1 || fail "wm density"
sleep 2
adb uninstall "$PKG" > /dev/null 2>&1 || true
if [ -f /tmp/sabil.apk ]; then adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"; else fail "no apk"; fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
adb logcat -c > /dev/null 2>&1 || true
sleep 3
# ١) صفحتين متقابلتين
for p in 446 100; do
  open "tab=mushaf&page=$p&full=1"; sleep 8
  shot "spread-$p.png"; echo "spread $p"
done
# ٢) لمسة على كلمة: نحطّ اللمسة على منتصف السطر السابع تقريبًا
open "tab=mushaf&page=446"; sleep 8
shot "tap-446-before.png"
adb shell input tap 540 1000 > /dev/null 2>&1 || fail "tap"
sleep 3
shot "tap-446-after.png"; echo "tap 446"
# ٣) تكبير بإيماءة سحب طويلة من المركز (لو التطبيق بيقرأ pinch مش هيتأثر)
open "tab=mushaf&page=100"; sleep 8
shot "zoom-100-before.png"
adb shell input swipe 540 1170 540 900 400 > /dev/null 2>&1 || true
sleep 3
shot "zoom-100-after.png"; echo "zoom 100"
adb logcat -d -s Sabil > passes.txt 2>&1 || true
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
