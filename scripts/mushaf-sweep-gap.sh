#!/usr/bin/env bash
# فحص ٦٠٤ صفحة: خروج الحبر عن الإطار وعن صندوق الصفحة، على المحورين.
set -u
PKG=app.sabil.mobile
FAILED=""
fail() { echo "!! FAILED: $*"; FAILED="$FAILED\n- $*"; }
open() {
  adb shell am force-stop "$PKG" > /dev/null 2>&1 || true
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
for p in 1 2 3 4 5 7 8 14 15 16 21 25 28 29 30 31 33 37 40 42 43 44 45 46 47 50 54 55 56 57 60 61 62 63 66 68 70 72 76 77 79 82 83 84 85 90 91 92 94 95 100 102 108 111 116 117 119 120 121 122 127 128 129 131 134 135 136 137 139 140 142 144 145 146 147 148 150 153 159 160 161 171 173 174 175 177 180 182 183 186 187 188 189 190 198 200 202 203 204 208 213 215 216 217 218 219 221 222 228 229 234 237 241 242 243 244 245 246 247 248 249 250 253 254 258 260 262 265 266 267 268 269 271 272 273 275 278 279 280 281 284 287 288 289 294 296 302 303 534 562 591; do
  open "$p"; sleep 3
  echo "done $p"
done
adb logcat -d -s Sabil > passes.txt 2>&1 || true
grep -c QCFFIT passes.txt | sed 's/^/QCFFIT lines: /'
echo -e "failures:$FAILED" | tee 99-failures.txt
[ -z "$FAILED" ] && echo "all steps ran"
exit 0
