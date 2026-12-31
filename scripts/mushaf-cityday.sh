#!/usr/bin/env bash
# ساعة المدينة على الجهاز: الجهاز على هونولولو والمدينة الافتراضية القاهرة.
#
# الهدف: إثبات إن الافتراضي في الأذكار والتاريخ الهجري بيتحسبوا بساعة المدينة،
# مش بساعة الجهاز. فرق التوقيت بين هونولولو والقاهرة ١٢ ساعة، فالساعة هنا
# بتفرّق بين الفئتين (صباح مقابل نوم) وبين يومين مختلفين في الهجري.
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
adb root > /dev/null 2>&1 || true
sleep 1
adb wait-for-device
adb shell settings put global auto_time_zone 0 > /dev/null 2>&1 || fail "auto_time_zone"
adb shell setprop persist.sys.timezone Pacific/Honolulu > /dev/null 2>&1 || fail "setprop timezone"
# من غير البلاغ ده الودجت والواجهة والنظام بيفضلوا على التوقيت القديم (اتقفش ٣١ ديسمبر)
adb shell am broadcast -a android.intent.action.TIMEZONE_CHANGED --es time-zone Pacific/Honolulu > /dev/null 2>&1 || fail "tz broadcast"
adb shell service call alarm 3 s16 Pacific/Honolulu > /dev/null 2>&1 || true
sleep 3
adb shell date | tee 01-device-clock.txt
adb shell date +%Z | tee -a 01-device-clock.txt
adb shell getprop persist.sys.timezone | tee -a 01-device-clock.txt
sleep 1
adb uninstall "$PKG" > /dev/null 2>&1 || true
if [ -f /tmp/sabil.apk ]; then adb install -r /tmp/sabil.apk > 02-install.txt 2>&1 || fail "install"; else fail "no apk"; fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 03-version.txt
sleep 3
# الأذكار: الفئة الافتراضية. القاهرة صباح، هونولولو بعد نص الليل (نوم).
open "tab=adhkar"; sleep 7; shot "adhkar.png"; echo "shot adhkar"
# الرئيسية: التاريخ الهجري والملخص.
open "tab=home"; sleep 7; shot "home.png"; echo "shot home"
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
