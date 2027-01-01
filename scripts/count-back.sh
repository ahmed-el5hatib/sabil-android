#!/usr/bin/env bash
# فحص الجهاز: عدّاد الصفحات عبر نص ليل المدينة، ووضع الصفحتين على بناء الإصلاح.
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

# ---------- أ) العدّاد عبر نص ليل المدينة (القاهرة ٢٣:٥٨ ثم ٠٠:٠٢) ----------
# العدّاد مكتوب في هيدر المصحف («قرأت اليوم X من Y»)، فبنفتح من غير ملء الشاشة.
setclock "123121582026.00"
open "tab=mushaf&page=447"; sleep 6; adb shell dumpsys window | grep -q "mCurrentFocus.*$PKG" || fail "app not in front A1"
sleep 14
# التطبيق بيرجع لوضع ملء الشاشة من آخر جلسة، والهيدر (فيه العدّاد) مش بيبان
# فيه. «خروج» عند (٩٤٩،٦٧) بيطلّع من ملء الشاشة؛ زرار الرجوع بيخرج من التطبيق
# للهوم سكرين (اتقفش ١ يناير: صورة الـafter طلعت لاونشر).
adb shell input tap 949 67 > /dev/null 2>&1 || true
sleep 3; shot "a-count-before.png"; echo "A before"
setclock "123122022026.00"
open "tab=mushaf&page=448"; sleep 6; adb shell dumpsys window | grep -q "mCurrentFocus.*$PKG" || fail "app not in front A2"
sleep 14
adb shell input tap 949 67 > /dev/null 2>&1 || true
sleep 3; shot "b-count-after.png"; echo "A after"
adb shell dumpsys window | grep -q "mCurrentFocus.*$PKG" || fail "app not in front A3"

# ---------- ب) وضع الصفحتين على نفس البناء ----------
adb shell wm size 2340x1080 > /dev/null 2>&1 || fail "wm size wide"
adb shell settings put system accelerometer_rotation 0 > /dev/null 2>&1 || true
sleep 2
open "tab=mushaf&page=446&full=1"; sleep 9
shot "c-wide-single.png"
adb shell input tap 760 320 > /dev/null 2>&1 || true
sleep 7; shot "d-wide-spread.png"; echo "B spread 446"
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
