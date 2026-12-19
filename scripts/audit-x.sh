#!/usr/bin/env bash
# Audit pass X (0.22.0): صفحة QCF4 بخطوط بتتحمّل وقت التشغيل، وصفحة تانية بخط تاني.
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }
adb wait-for-device
adb shell settings put global heads_up_notifications_enabled 0 || true
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true

# تثبيت جديد: مفيش أي خط متخزّن. الصفحة ٣ لازم تفتح وخطها يتنزّل وقت الفتح.
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=3&full=1'" > /dev/null 2>&1 || true
sleep 5; shot x1-page3-early.png
sleep 12; shot x2-page3-loaded.png

# صفحة تانية بخط مختلف — تتأكد إن التحميل عند الطلب شغال لكل صفحة.
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 1
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=100&full=1'" > /dev/null 2>&1 || true
sleep 12; shot x3-page100.png

# نفس الصفحة تاني بعد إعادة التشغيل — المفروض تفتح فورًا من الخط المخزّن.
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 1
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=3&full=1'" > /dev/null 2>&1 || true
sleep 6; shot x4-page3-cached.png

# شريط الحالة/الهيدر عشان نعرف مكان زر الإعدادات (⋮).
adb shell am force-stop "$PACKAGE" > /dev/null 2>&1 || true
sleep 1
adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery 'tab=mushaf&page=3&full=0'" > /dev/null 2>&1 || true
sleep 6; shot x5-header.png
echo done
