#!/usr/bin/env bash
# عبور نص ليل المدينة على الجهاز: صفحة قبل منتصف ليل القاهرة وصفحة بعده.
#
# الجهاز على UTC، والمدينة الافتراضية القاهرة (+٢). بنحرّك ساعة الجهاز بنفسنا
# عشان نعبر نص الليل في دقيقة بدل ما نستنى. المطلوب: «قراءة المصحف اليوم» في
# الرئيسية ترجع ١ بعد نص الليل، مش ٢ — يعني العدّاد بيتقلب على يوم المدينة.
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
adb shell setprop persist.sys.timezone UTC > /dev/null 2>&1 || fail "setprop tz UTC"
adb shell am broadcast -a android.intent.action.TIMEZONE_CHANGED --es time-zone UTC > /dev/null 2>&1 || true
sleep 1
adb uninstall "$PKG" > /dev/null 2>&1 || true
if [ -f /tmp/sabil.apk ]; then adb install -r /tmp/sabil.apk > 02-install.txt 2>&1 || fail "install"; else fail "no apk"; fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || fail "grant notifications"
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 03-version.txt
sleep 2
# القاهرة ٣١ ديسمبر ٢٣:٥٨ = UTC ٢١:٥٨
setclock "123121582026.00"
open "tab=mushaf&page=447"; sleep 6; adb shell dumpsys window | grep -q "mCurrentFocus.*$PKG" || fail "app not in front before"
sleep 14; shot "a-mushaf-before.png"
open "tab=home"; sleep 6; shot "b-home-before.png"; echo "before shot"
# القاهرة ١ يناير ٠٠:٠٢ = UTC ٢٢:٠٢
setclock "123122022026.00"
open "tab=mushaf&page=448"; sleep 20; shot "c-mushaf-after.png"
open "tab=home"; sleep 6; shot "d-home-after.png"; echo "after shot"
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
