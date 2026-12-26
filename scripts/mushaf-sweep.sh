#!/usr/bin/env bash
# مسح ٦٠٤ صفحة على ١٠٠٪ في جلسة واحدة: نقلب بالزر "التالية" ونسجّل سجل QCFSWEEP.
# السجل بيطلع من الـrenderer بأرقام كل صفحة (حبر مقابل إطار على الأربع حواف).
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
adb wait-for-device
adb uninstall "$PKG" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk > 01-install.txt 2>&1 || fail "install"
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true
adb shell dumpsys package "$PKG" | grep -E 'versionName' | head -1 | tee 02-version.txt
adb shell svc wifi enable > /dev/null 2>&1 || true
adb logcat -c > /dev/null 2>&1 || true
sleep 3
adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
sleep 1
adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery 'tab=mushaf&page=1'" > /dev/null 2>&1 || true
sleep 26
adb exec-out screencap -p > 03-page1.png
# زر "التالية" في شريط التحكم السفلي (RTL: على الشمال)
for i in $(seq 1 620); do
  adb shell input tap 113 2062 > /dev/null 2>&1
  sleep 1.8
done
sleep 3
adb logcat -d -s Sabil > sweep-logcat.txt 2>&1 || fail "logcat"
grep -c 'QCFSWEEP' sweep-logcat.txt | sed 's/^/QCFSWEEP lines: /'
PAGES=$(grep -o '"page":[0-9]*' sweep-logcat.txt | sort -u | wc -l)
echo "distinct pages: $PAGES"
[ "$PAGES" -ge 600 ] || fail "coverage: only $PAGES pages logged"
adb exec-out screencap -p > 90-last.png
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
