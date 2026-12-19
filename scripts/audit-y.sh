#!/usr/bin/env bash
# Audit pass Y (0.22.1): خط الصفحة ٥٨٤ (اللي كان بيرجّع 403)، عرض الشاشة الضيقة، وكارت الخطوط.
set -u
PACKAGE=app.sabil.mobile
shot() { adb exec-out screencap -p > "$1" || true; echo "shot $1"; }
launch() { adb shell am force-stop "$PACKAGE" > /dev/null 2>&1; sleep 1; adb shell "am start -W -n $PACKAGE/.MainActivity -e sabilQuery '$1'" > /dev/null 2>&1 || true; }
adb wait-for-device
adb shell settings put global heads_up_notifications_enabled 0 || true
adb uninstall "$PACKAGE" > /dev/null 2>&1 || true
adb install -r /tmp/sabil.apk || exit 1
adb shell pm grant "$PACKAGE" android.permission.POST_NOTIFICATIONS > /dev/null 2>&1 || true

# ١) صفحة ٣ من تثبيت جديد: خطها بيتنزّل وقت الفتح، والمقاس لازم يحترم العرض.
launch 'tab=mushaf&page=3&full=1'
sleep 16; shot y1-page3.png

# ٢) صفحة ٥٨٤: خطها QCF4_Hafs_45 — اللي كان jsDelivr بيرفضه بـ403.
launch 'tab=mushaf&page=584&full=1'
sleep 16; shot y2-page584.png

# ٣) شاشة ضيقة (٣٦٠dp): لازم السطور تدخل كاملة من غير قص.
adb shell wm size 360x780 > /dev/null 2>&1 || true
adb shell wm density 160 > /dev/null 2>&1 || true
sleep 2
launch 'tab=mushaf&page=3&full=1'
sleep 12; shot y3-narrow.png
adb shell wm size reset > /dev/null 2>&1 || true
adb shell wm density reset > /dev/null 2>&1 || true
sleep 3

# ٤) كارت الخطوط في الإعدادات: زر ⋮ في الهيدر.
launch 'tab=mushaf&page=3&full=1'
sleep 10
adb shell input tap 228 207 || true
sleep 3; shot y4-settings.png
echo done
