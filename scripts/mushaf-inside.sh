#!/usr/bin/env bash
# فحص الخروج بره الإطار على اتجاهين: عيّنة تشمل كل الصفحات المقيّدة وأوسع كتل الطبعة.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
  sleep 0.5
  adb shell "am start -W -n $PKG/.MainActivity -e sabilQuery 'tab=mushaf&page=$1'" > /dev/null 2>&1 || true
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
adb shell svc wifi enable > /dev/null 2>&1 || true
sleep 3
for p in 1 19 61 79 90 100 121 156 162 181 221 240 241 272 274 284 291 301 313 361 371 372 374 421 446 447 451 452 453 456 465 466 474 481 496 499 507 520 521 526 528 529 530 531 534 535 537 541 560 563 564 565 566 567 568 569 572 574 575 576 577 578 579 580 581 582 583 584 585 586 587 588 589 590 591 592 593 594 595 596 597 599 600 601; do
  open "$p"; sleep 4
  echo "done $p"
done
adb logcat -d -s Sabil > passes.txt 2>&1 || true
grep -c QCFFIT passes.txt | sed 's/^/QCFFIT lines: /'
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
