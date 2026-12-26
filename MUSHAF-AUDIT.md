# Mushaf audit — state as of 2026-12-26 07:35 (Africa/Cairo)

## Confirmed by tool results
- Latest release: v0.22.24, 2026-12-25T15:38:38Z, author ahmed-el5hatib,
  asset Sabil-0.22.24.apk 28,047,610 B, sha256 1903343a553a3980b568e17f0f3c987d978c6e8bad65f49dfbe67d40d8a8d48f,
  core pin 68fd3b4.
- APK contents: 608 assets/www/qcf4/*.json (frames/inkfix/blocks/lines/pages), no QCF4 font files.
  Only Cairo/Amiri/ArefRuqaa bundled.
- Fonts at the pinned jsDelivr commit return 200 (QCF4_Hafs_01_W.woff2 946,364 B; _45_W 708,856 B,
  font/woff2); raw.githubusercontent mirror 200.

## Emulator runs (mobile-verify workflow, branch audit/multisura)
- 51902464377 v0.22.24, script scripts/mushaf-fonts.sh: online p1/p604 render; offline+pm clear -> app's
  own error message («التنزيل ما كمّلش»), not misplaced glyphs. logcat greps empty.
- 51902824834 v0.22.15 / 51902826480 v0.22.24, script scripts/mushaf-compare.sh (offline + cached font):
  - both install, open, render QCF glyphs correctly from cached font (no network, ping unreachable)
  - 0.22.24 offline-cached screenshots are byte-identical (md5) to its online ones -> deterministic
  - no font/CDN/CORS errors in logcat on either build
  - LAYOUT: on BOTH builds the page is taller than the visible area; the frame's bottom edge is cut off
    under the bottom nav bar. 0.22.15 p1: last line + ayah marker sit at the very bottom, frame bottom
    never visible. 0.22.24 p1/p604: band heights and corners better, bottom still cut (p604 loses the
    last surah band's basmala under the bar).

## Conclusion so far
- Font loading path is NOT the visible cause on either build; a missing font produces the app's error
  message, not wrong glyphs.
- Updating to 0.22.24 does not fix what he describes: the page still does not sit fully inside its frame
  in the app's own viewport (emulator, Pixel-class 1080x2340 WebView).
- Open: whether the page is meant to scroll or to fit the viewport; whether the fit is computed against
  the frame box rather than the visible box on mobile; 604-page measurement on the Android viewport
  (the 604/604 result was measured on desktop); desktop/web parity; Madinah page-image option
  (size + licensing).

## Evidence
/downloads/evcmp/2215/, /downloads/evcmp/2224/ (10/11 online, 30/31 cached-offline, 40 no-cache, logcats)
/downloads/evfont/ (first v0.22.24 run)

## Layout cause (probable), 2026-12-26 07:40
- `src/renderer/src/styles.css` `.mushaf-stage { height: min(60vh, 760px); min-height: 420px }`.
  QcfPage derives the paper size from the stage height and the print ratio 1400:2017.
- On the emulator (1080x2340): header ends ~y=363, bottom control bar starts ~y=1972.
  60vh = 1404 px. Header + stage + bottom bar exceed the viewport, so the frame's bottom border
  lands behind the bottom bar (frame visible from ~y=667 down past y=1972, bottom border never shown).
  Same on 0.22.15 and 0.22.24 -> not a version regression, a sizing rule.
- Next: measure stage/frame rects against the real available box in a browser at device sizes;
  fix by sizing the stage to the actual free height (viewport minus header and bottom bar), not 60vh.

## Madinah page images vs QCF fonts (draft judgement, needs size + licence checks)
- Accuracy: images are exact by construction; no font metrics, no per-page inkfix, no reflow class of bug.
- Interaction lost: word-level tap, hifz reveal, tajweed colouring, search inside the page; ayah
  highlight only via overlay boxes.
- Size: 604 pages; must measure real bytes for a candidate set before promising anything.
- Licence: must be verified at the source before shipping anything.

## CORRECTION 07:45
The screenshots are the fullscreen reader (`.mushaf-full-overlay`), not the card view. So
`.mushaf-stage { height: min(60vh,760px) }` is NOT the element in play. In fullscreen the stage is
`flex: 1; min-height: 0` inside a `100dvh` column, and `.mushaf-full-stage.hud-open` reserves
`padding-top: 92px; padding-bottom: calc(104px + safe-area)`. The top and bottom HUDs are `position: fixed`.
Open question: whether the reserved 104px matches the real bottom HUD height at device CSS size, and
whether `100dvh` in the Android WebView includes the system navigation bar area.

## Next run: measure, do not guess
Use the WebView's devtools socket over adb
(`adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>`, then CDP Runtime.evaluate) and read
getBoundingClientRect for: .mushaf-full-overlay, .mushaf-full-stage, .mushaf-full-hud.top/.bottom,
.qcf-page, .qcf-frame; plus innerHeight/visualViewport and window.devicePixelRatio. That turns the
screenshot reading into numbers on the actual app.

## Likely root cause found in code (07:50), needs one measurement to confirm
QcfPage `layout()` sizes the page from the PARENT's clientHeight:
  const host = boxEl.parentElement; const hostH = host.clientHeight
In the fullscreen reader that parent is `.mushaf-full-stage`, and with the controls open it has
`padding-top: 92px; padding-bottom: calc(104px + safe-area-inset-bottom)`. CSS `clientHeight`
INCLUDES padding, so the page is sized to the stage height plus the 196px of reserved padding.
Result: the page is ~196 CSS px too tall and its bottom (frame border, and on p604 a whole basmala)
slides under the fixed bottom bar. Shipped CSS confirmed inside the v0.22.24 APK
(`assets/www/assets/app.js` contains `mushaf-full-stage.hud-open{padding-top:92px;padding-bottom:calc(104px + env(safe-area-inset-bottom))`
and `.mushaf-full-overlay{...height:100dvh...}`).
Fix shape: compute the content box (clientHeight minus computed paddingTop/paddingBottom, same for
width) before deriving pageW/pageH. Card view has no padding on .mushaf-stage, so it should not move.
Then verify: build, emulator screenshot, and the CDP rect dump.

## Measurement plan (tools available in the workspace box)
- google-chrome exists at /usr/bin/google-chrome; python3 has PIL; node 22; no playwright module.
- Serve the shipped bundle: /tmp/apk24/assets/www (already unzipped from the v0.22.24 APK).
- Drive Chrome headless with --virtual-time-budget + --dump-dom and a same-origin wrapper page that loads
  index.html in an iframe of exactly 393x851 (CSS px = 1080x2340 / dpr 2.75) and prints rects of
  .mushaf-full-overlay, .mushaf-full-stage, .mushaf-full-hud.top/.bottom, .qcf-page, .qcf-frame
  plus innerHeight/devicePixelRatio into the wrapper DOM.
- Device-side numbers from the emulator: wm size, wm density, dumpsys window (nav bar / insets).
- First find how the bundle reads the launch query (grep app.js for the param name the native layer uses).

## Shipped 0.22.25 (08:00, 26 Dec)
- core 7427c33 (QcfPage layout uses host content box), android 658817e, tag v0.22.25,
  release published 05:47:55Z, digest sha256:c789cfc5bbe6901c042582738d207276e99a9aec6aef391e887f324e080d1c62.
- Emulator (1080x2340, run 51905115679): page 1, 100 (dense, 15 lines) and 604 all render fully inside the
  frame; frame bottom border visible; 604 keeps its third basmala. Before: /downloads/evcmp/2224/,
  after: /downloads/evfit/, zoom: /downloads/evzoom3/.

## Open defect found while checking zoom (run 51906098616)
- Zoom = `fontSize: size * fontScale` on the page element (QcfPage line ~1031). The frame does not grow,
  so at 140% on page 100 the text runs to and over the frame edges (screenshot 23-zoomed-page.png).
  Fix shape: make zoom scale the page box (and therefore the frame) with the stage scrolling when the
  page is bigger than the viewport, instead of scaling glyphs inside a fixed frame. Needs care: size is
  computed from the frame, so the box must be resized before the fit and the *fontScale multiplier removed.
- Button coordinates on 1080x2340 reader: ⋮ at (144,311); إعدادات المصحف "+" at (537,599);
  "تلقائي" chip at (396,599); "اقفل" at (100,267). uiautomator exposes no WebView text.

## Still open
- Zoom/frame defect above.
- Font path under block and throttle (jsDelivr blocked, slow, offline with cache).
- Desktop and web parity for the same fit bug (same core, so the padding bug is fixed everywhere;
  the card view `.mushaf-stage` has no padding, so it should be unchanged — verify on desktop).

## Madinah page images — measured (26 Dec 08:05)
- Candidate set: SakinaDevGroup/mushaf-madani-cdn, pinned commit 7679356, `light/`.
  GitHub tree API: 604 blobs, 122,302,281 bytes = 116.6 MiB, average 197 KB/page, 1080x2160 PNG.
- Repo total (light+dark): 233 MiB.
- Re-encode sample (pages 1, 100, 604, PIL WebP): q80 ~84 MB, q60 ~68 MB for the whole set. Palette PNG is
  already efficient for this artwork, so WebP does not buy much.
- **The images are not scans of the print.** `tools/render_pages.py` renders them in headless Chrome from
  `KFGQPC_V4_layout` — index.html + 604 per-page COLR/CPAL colour fonts (`QPC_Page_<n>`, `SurahHeader`,
  `Bismillah`) + script/quran_pages.json — flattened onto a 1080x2160 (1:2) sheet with the text block
  centred. So the "image" option is another font-rendered layout from a different font family, not a
  pixel-exact copy of the printed page.
- Licence: the repository has no licence file and GitHub reports `license: none`. Because the images are
  renders of KFGQPC fonts, the binding terms are the font source's, not this mirror's. Not yet resolved:
  a KFGQPC statement that permits redistribution of rendered page images.

## 26 Dec 08:37 — state
- Shipped: 0.22.25 (fit from content box), 0.22.27 (zoom scales the page; fontScale in layout deps).
- 0.22.26: zoom made text SMALLER at 140% (stale closure) — superseded by 0.22.27.
- 0.22.28: cache reset on every ResizeObserver call oscillated; page 100 at rest had text 35 px outside the
  left border and 30 px past the bottom. Reverted in core 3a12554; release set to DRAFT so the updater
  skips it. Latest visible release = v0.22.27.
- Reference check: SakinaDevGroup p100/p604 ink = 4.72%..95.93% of page width; our frame at 4.5%/95.5% ->
  the reference itself crosses the right line by 0.43%. Ours crosses by ~1.0% (2.6 CSS px on a 257 px page).
  Decision: leave it; matching the reference is the standard.
- DOM (CDP, shipped bundle, phone-size viewport): at hud-on/off/back the lines stay inside the frame except
  the same right overhang; font re-fits 17px -> 91px when the controls hide.
- OPEN: device capture of the hud-hidden state. Double-tap at (540,1200) worked once and then produced
  byte-identical screenshots four runs in a row. Need a reliable hide (the round "≡" button top-right is the
  SHOW-controls button; the hide gesture needs finding) before claiming anything about that state.

## 26 Dec 08:57 — hide/show controls, measured on device (1080x2340, page 100)
Method: fast double-tap inside one adb shell call (`input tap x y; input tap x y`) — reliable; slow taps are not
(dblclick needs <300ms). Ink vs frame from /tmp/m2.py.

- 0.22.27: hud-on ink 197..896 vs frame 192..888 (8px past right, 0 left). After hiding: ink 22..1019 vs frame
  69..1011 -> **47px outside on the left**, stable at 3/8/15s. After showing again: ink 196..896 -> clean.
- 0.22.29 (resizeTick, geometry re-applied on host change): hiding FIXED (ink 73..1019 vs frame 69..1011,
  4px inside left, 8px past right). Showing again: **ink 157..896 -> 35px outside left**, stable at 4/14/24s.
- 0.22.30 (same + 450ms debounce after the padding transition): identical to 0.22.29. Debounce did not help.
- Conclusion: the geometry re-apply fixes the grow direction and breaks the shrink direction. Root cause is in
  the fit cache (CDP shows page font 84px after returning vs 55px at first show — the size is not recomputed on
  shrink), not in the observer timing.
- Both 0.22.29 and 0.22.30 are set to DRAFT; v0.22.27 stays the visible latest.

## Matrix baseline on the shipped 0.22.27 (26 Dec 09:03), page 100 unless noted
Run 51912545406. frame_x and ink_x are device px on 1080x2340; "outside" = ink beyond the drawn border.
- 01 100% controls on:       frame 192..888  ink 197..896  -> 8px past right
- 02 100% hide:              frame 69..1011  ink 22..1019  -> **47px outside left** FAIL
- 03 100% show again:        frame 192..888  ink 196..896  -> ok (8px right)
- 04 100% hide 2nd:          frame 69..1011  ink 22..1019  -> FAIL
- 05 100% show 2nd:          frame 192..888  ink 196..896  -> ok
- 06 140% on:                frame 72..1032  ink 77..1040  -> ok (8px right)
- 07 140% hide:              frame 89..1015  ink 24..1040  -> **FAIL** (12105 ink px outside left)
- 08 140% show again:        frame 72..1032  ink 75..1040  -> ok
- 09 restart, zoom persisted:frame 72..1032  ink 79..1040  -> ok
- 10 restart, hide:          frame 89..1015  ink 24..1040  -> FAIL
- 11 restart, show again:    frame 72..1032  ink 64..1040  -> **43px outside left** FAIL (first round trip ok, second not)
- 12 page 604 at 140%:       frame 72..1036  ink 87..1040  -> 41px past right (multi-surah page)
- 13 page 1 at 140%:         frame 72..1032  ink 169..943  -> clean
Verdict: 0.22.27 fails 5 of 13 cells. Fix the shrink path, then re-run this exact matrix and require all 13 clean.

## 26 Dec 09:31 — instrument + two failed fix attempts
- Instrument: temporary console.error('QCFDBG ...') in layout()/fitWidth, logged to logcat via
  MainActivity.onConsoleMessage(ERROR) -> note() -> Log.i("Sabil"). Debug build installed on the emulator.
- What the device log shows: at startup layout() runs twice (hostH 453 pad 0, then hostH 754 pad 92/104;
  pageW 279, pageH 558, frameH 413, target 23.33) and fitWidth runs twice. **After a hide/show double-tap,
  no further QCFDBG lines at all** — neither layout() nor fitWidth() runs again. The geometry therefore
  stays at whatever the previous state computed.
- Attempt 1 (0.22.29/30): re-apply geometry from a ResizeObserver tick (+450ms debounce). Device matrix:
  hide fixed, show-again broke (35px left). Attempt 2 (0.22.32): layoutKey prop from Mushaf (hudOpen) into
  QcfPage deps. Device matrix on 0.22.32: on ok, off ok, on2 35px left, off2 47px, 140% on 48px left,
  restart off 24px left — worse, 8 of 13 cells fail. Both attempts reverted; core is back to 0.22.27
  behaviour (8d227aa).
- Next: the toggle must produce a full re-layout on the device, and the fit must start from a deterministic
  value. The logcat instrument is the way to see it; it was removed with the revert, re-add it (temporary,
  never released) before the next attempt.
- Test releases v0.22.31 (debug) and v0.22.32 (matrix) were deleted; the updater sees v0.22.27 as latest.

## 26 Dec 09:52 — ROOT CAUSE FOUND AND FIXED (core dc440da / test build 0.22.35)
- Instrument (logcat via console.error -> MainActivity note()) shows on the device: layout and fit DO run on
  both toggle directions (my earlier "no work happens" reading was wrong: the first instrument logged after
  the early returns).
- The real defect: the fit loop writes intermediate font sizes onto `.qcf-page` inline. When the converged
  size equals the React state, setSize() is a no-op, React does not re-render, and the intermediate inline
  font-size survives — so `getComputedStyle(pageEl).fontSize` (15.3px) did not match the size the geometry
  used (26). Text laid out for 26px on a 15.3px page crosses the frame.
- Fix: set the page font-size to `size` before measuring (pageScale = 1) and to `applied` before
  applyLineGeom. Deterministic, no dependence on React re-rendering.
- Device matrix on 0.22.35 (13 cells): on/off/on2/off2/on3 at 100% all stable and identical to the first
  cell; 140% on/on2 and after restart stable; page 604 at 140% overhang 41px -> 4px; page 1 clean.
  Remaining: 140% with controls HIDDEN crosses the left border by 11px and the right by 25px (crop
  /downloads/evzj/crop-07-left.png shows the glyph crossing the line). 11 of 13 cells clean.
- v0.22.35 kept as a DRAFT. Debug releases v0.22.33/v0.22.34 deleted. Latest visible = v0.22.27.

## 26 Dec 10:03 — safe test path, and release-feed incident
- INCIDENT: POST /releases creates the git tag, mobile.yml triggers on refs/tags/v*, so CI built and PUBLISHED
  its own release (draft=false) for v0.22.36 ~55s after my call. Prerelease did not protect. 0.22.36 was
  offered to the user's updater briefly; set back to draft at 09:59. Newest published = v0.22.27.
- GATE FIXED: mobile-verify.yml now takes `run_id` and downloads that run's `sabil-android` artifact with
  GITHUB_TOKEN (`gh run download`), no release and no tag. Verified end to end on run 51919062507:
  "fetch the apk under test" success, build skipped. From now: no tags, no release API calls for test builds.
- Matrix on 0.22.36 (identical to 0.22.35): 11/13 clean. Remaining: 140% with controls hidden —
  ink 78..1040 vs frame 89..1015 (11 px outside left, 25 px outside right). The extra re-fit pass changed
  nothing, so it is not a late frame change; at 140% the page is wider than the reading area and the line
  geometry appears to be computed against the page width rather than the frame's inner width (36 px ≈ the
  4.5% side inset). Next: instrument targetW/pageW in the fit for that state.

### Next-run plan for the 140%-hidden cell (line numbers as of core f6786af)
QcfPage.tsx fit path:
- 616 `frameInnerFit = element.clientWidth` (element = frame) ; 617 gapTarget ; 620 `inner` fallback chain
- 655 `pageScale = 1`, 656 `applied = size`, loop 670-673 writes intermediate inline font-size, 675 final write
- 694-698 `QCFDBG fit-exit` already logs frame/page/firstLine rects and padT — this log IS the instrument;
  run mushaf-hudhide2.sh and read `adb logcat -d -s Sabil | grep fit-exit` for the 140%-hidden state.
- 703 re-fit fires only when frame width changed >0.5px; .36 showed it does not fix the cell.
- 812 `limit = frameEl.clientWidth * 0.92 * unitNow` (line-2 path)
Open question to answer from fit-exit: is `frame.width` smaller than the visible reading area when controls are
hidden (fit uses a stale/short width → font too big → ink spills both sides), or is page.width > frame.width with
geometry computed from page.clientWidth? Compare frame[2] and page[2] in the log against ink extents.

## 26 Dec 10:21 — 0.22.37 matrix: the frame is what breaks at 140%, not the fit
Build: main 8796040 → run 51920111091 → matrix run 51920228841 (mobile-verify, artifact path, version 0.22.37,
core b682ab4). All 13 steps ran, no failures. Frame vs ink, device px (frame = golden border columns, ink = glyph
columns, /tmp/m2.py):
  100% on      frame 192..888   ink 197..896    ink inside
  100% off     frame  69..1011  ink  74..1019   ink inside
  100% on2/off2/on3 identical (stable)
  140% on      frame  72..1032  ink  79..1040   ink 8px past right
  140% off     frame  89..1015  ink  78..1040   ink 11px past left, 25px past right   <-- the failing cell
  140% on2     frame  72..1032  ink  79..1040
  restart 100  frame  72..1032  ink  79..1040
  restart off  frame  89..1015  ink  78..1040
  p604 140%    frame  72..1036  ink  87..1040   ink 4px past right
  p1           frame  72..1032  ink 169..943   inside
New instrument `QCFDBG settle` (900ms after the fit, logs frame rect before/after): moved:false, dx/dw/dy/dh = 0
in BOTH 140% states. So the frame does NOT move after the fit — the stale-frame idea is dead, and so is the
scrollbar-gutter theory.

What the settle log does show, in page CSS px (device = 2.8125×):
  140% off, last fit:  frame 32.5..369.3 (336.8)   firstLine 34..367.8  (fit put it INSIDE the frame)
  140% off, settle:    frame 32.5..369.3 (336.8)   firstLine 25.9..378.6 (352.7)  <-- applyLineGeom moved it OUT
Cause: applyLineGeom rewrites every line from the print rows, as fractions of the PAGE width (pageW =
pageEl.clientWidth, 274.6 CSS → 384.4 after the 1.4 transform). The print's ink box is 0.913 of the page. Our
frame at 100% is 0.91 of the page (matches the print, cell is clean); at 140% the frame is 0.876 of the page, so
print-fraction geometry is 3.7% wider than the frame on each side. The fit computes correct frame-relative
geometry, then applyLineGeom overwrites it — which is why the extra re-fit in 0.22.36 changed nothing.
Next change: make applyLineGeom map the print's ink box onto the FRAME box (same as the fit does) instead of the
page box, so ink stays frame-relative at every zoom. At 100% frame≈print box, so that cell should not move;
verify on the matrix, not on reasoning.

## 26 Dec 10:32 — 0.22.39: the shape was the bug. 140%-hidden cell now matches 140%-visible
Diagnosis (0.22.38 geom log, CSS px, no transform anywhere):
  100%            page 279x558   pad 70.9/12.6   frame 253.8 (0.91 of page)
  140% showing    page 384x781   pad 99.3/17.6   frame 348.8 (0.908)
  140% hidden     page 384x1056  pad 134.2/23.8  frame 336.5 (0.876)   <-- page lost the print aspect
Side inset is 2.25% of page HEIGHT in all three states, so the frame is a fixed fraction of the page's own
box; the page box is what changed shape. Cause: `pageW = min(hostW, hostH*PAGE_RATIO) * zoom` then CSS
`max-width:100%` clamps the rendered width to hostW while the px height stays computed from the unclamped
width (377*1.4=528 wide -> 1056 tall, clamped to 384 wide). Only bites when zoomed width > reading area.
Fix (core 182e2ee): `pageW = min(hostW, min(hostW, hostH*PAGE_RATIO)*zoom)`, `pageH = pageW/PAGE_RATIO`.

Matrix on 0.22.39 (run 51921622208, version on device 0.22.39, all steps ran):
  100% on/off/on2/off2/on3: frame 192..888 / 69..1011, ink 197..896 / 74..1019  (identical to 0.22.37)
  140% on    frame 72..1032  ink 79..1040   (right overhang 8)
  140% off   frame 72..1032  ink 78..1040   (right overhang 8)   <-- was frame 89..1015: 11px left + 25px right
  140% on2   frame 72..1032  ink 79..1040
  restart on/off: same as on/off
  p604 140%  frame 72..1035  ink 88..1040   (right overhang 5)
  p1         frame 72..1032  ink 168..944   (inside)
Remaining deviation, uniform at every zoom: ink right edge 8 device px past the frame (0.7% of page width).
Reference light/p<N>.png ink ends at 95.93% while our frame line is at 95.5%, i.e. the print itself overhangs
by 0.43% (4.6px at 1080). So ~3px of the 8 is ours. Left side is inside everywhere.
TODO before any release: strip QCFDBG (layout-enter, ro, fit-enter, fit-exit, settle, geom) from QcfPage.tsx.

## 26 Dec — right-edge overhang: considered, deliberately not changed
Every cell's ink ends 8 device px past the frame line (0.7% of page width): 8 at 100% (ink 896 vs frame 888),
8 at 140% (1040 vs 1032), 5 on p604. The reference (SakinaDevGroup/mushaf-madani-cdn 7679356, light/p<N>.png)
ends its ink at 95.93% of the page while our frame line sits at 95.5%, so the print itself overhangs that line by
0.43% (4.6px at 1080). ~3px of our 8 is ours: it is the frame line drawn marginally inside where the source ink
ends, not text in the wrong place. Closing it means moving the frame line, which re-cuts the frame against the
print on all 604 pages to satisfy one edge. Decision: leave it. Left edge is inside the frame in every cell.
This supersedes the earlier note about the same overhang; do not reopen.

## 26 Dec 10:41 — published v0.22.40, verified on the release asset itself
Clean build: core 0c48fa8 (all QCFDBG stripped), and8 main 0e7f908, version 0.22.40, tag v0.22.40.
Release https://github.com/ahmed-el5hatib/sabil-android/releases/tag/v0.22.40 (draft=false, author
ahmed-el5hatib, asset Sabil-0.22.40.apk 28 MB, notes print core 0c48fa8).
Evidence runs install the RELEASE ASSET (mobile-verify apk_url input), not an artifact:
  51923279725 (scripts/mushaf-604-100.sh): versionName 0.22.40, p100 frame 192..888 ink 197..896,
    p604 frame 192..888 ink 204..896. Screenshots byte-identical (md5 f05f4769 / 1089d1d3) to the
    same script run on the main-branch artifact, so the released binary renders what was verified.
  51923268812 (scripts/mushaf-matrix.sh): all 13 cells, numbers identical to 0.22.39:
    100% on x3 192..888 / ink 197..896 ; 100% off x2 69..1011 / ink 74..1019
    140% on 72..1032 / 79..1040 ; 140% off 72..1032 / 78..1040 ; 140% on2 72..1032 / 79..1040
    restart on/off 72..1032 ; p604@140% 72..1035 / 88..1040 ; p1 72..1032 / 168..944
  logcat dumps in the matrix run contain zero QCFDBG lines (instrument gone from the shipped binary).
OPEN, pre-existing, not from this change: page 604 at 100% — the last line (مِنَ الْجِنَّةِ وَالنَّاسِ) crosses
the frame's bottom border. Border rows 1866..1869, glyph bottoms 1886 (~20px below). The 100% page box is
unchanged by 182e2ee (279x558 before and after), so this predates the zoom fix. Crop: /downloads/evrel/crop-604-border.png.
Next: font path under block/throttle, and desktop/web parity from core 0c48fa8.

## 26 Dec 10:53 — full 604-page sweep (instrument core 6af0bf5, build 0.22.41 a07ccfb)
Instrument: after fit+geometry, log `QCFSWEEP {page, frame:[w,h], ink:[w,h], d:{left,right,top,bottom}, size}` where
d = frame edge minus ink edge in page CSS px (positive = ink inside). Script scripts/mushaf-sweep.sh installs once,
opens page 1, taps the next-page button (113,2062) 620 times, dumps logcat. Run 51924404981.
Inset facts from the geom log (100%, page 279x558): side inset 12.6 = 2.25% of page HEIGHT; top 70.9 = 12.7% of
height; bottom 71.4 = 12.8%. Print's side margin is 4.72% of WIDTH, so our side inset only matches while the page
keeps the 1:2 print shape.
Font-path test on the release APK (run 51923961461): harness failure — `adb root`/remount refused on this image, so
the /etc/hosts blocks for cdn.jsdelivr.net and raw.githubusercontent.com never applied. 99-failures lists both.
Blocked/offline font paths remain UNTESTED; need private DNS or a proxy instead of /etc/hosts.

## 26 Dec 11:15 — full sweep result: 86 pages cross the bottom border, all of them surah-header pages
Sweep run 51924404981 (script scripts/mushaf-sweep.sh, instrument core 6af0bf5, build 0.22.41). Log holds 602 of
604 pages (1 and 2 unmeasured — rendered before the log buffer caught up), pages 3..604 with no gaps or repeats.
Per-page CSV: sweep-604.csv (page, ol/or/ot/ob = overflow outside the frame on each edge in page CSS px,
fw/fh frame size, size font, heads = surah headers, lines).
Baselines across 602 pages (median): right 3.15 outside, top 8.55 outside (font box ascent), bottom 3.2 inside,
left 0.34 inside. Word boxes, not glyph pixels — the top/right baseline is the font's own box.
Findings:
- right: 601/602 pages, uniform 3.15 px (~9 device px) — the accepted print overhang. 3 pages worse by >2.5 (272, 284, 156).
- top: 58 pages worse than baseline by >2.5, worst 16.2 — all with zero surah headers.
- left: 3 pages, max 2.3 (332, 596, 604).
- bottom: 86 pages cross the frame. Worst 19.1 (537, 404, 305, 574, 523...). Full list in the message of 11:15.
  Class: 86/86 have >=1 surah header (83 with one, 1 with two, 2 with three incl. 604). Of 98 header pages, 86 fail
  and 12 pass. All 506 no-header pages are clean on the bottom edge.
Visually confirmed page 537: the border runs through the last line. Evidence /downloads/ev240/page-537.png,
crop-537-bottom.png.
Next: vertical fix on the header class, checked against sweep-604.csv (the 86 must go to zero and the 506 must not move).

## 26 Dec 11:37 — band-page frame fix, first two builds
Cause B confirmed by measurement: print block (blocks.json) vs our block, fractions of page height.
  100 (no header): print 13.06..86.85 h73.79 | ours 11.53..85.65 h74.11  -> agree within 0.5%; top overshoot is the word box.
  537 (1 header): print 9.44..90.09 h80.65 | ours 16.05..90.13 h74.08   -> our block is SHORTER, same bottom.
  604 (3 headers): print 5.65..96.57 h90.92 | ours 12.06..87.44 h75.38
Frame inner box on 1-header pages was the fixed 13.1/13.3 margins = 13.1..86.7, i.e. inside the print's own ink box.
Fix: `blk` (qcfBlock) now used for every full page including band pages; band pages get 1.2% page-height air
outside the block on both ends (hasBand), header-free pages keep their old expression untouched.
- 0.22.43 (core c1fb73b) had the bottom padding sign wrong (added the air instead of subtracting): 86 -> 73 pages
  still crossing, worst 19.1 -> 10.2. Fixed in f01f360.
- Instrument: QCFSWEEP was logging mid-fit, so per-page numbers jittered up to 3.2px between runs on untouched
  pages (125 of 506 "moved" >0.5px). Moved into the 900ms settle probe; sweep-604.csv from 0.22.41 is therefore
  a class-level baseline, not a page-identity baseline. Re-baseline from the settled sweep.
Sweep of 0.22.44: run 51929184668.

## 26 Dec 11:53 — 0.22.44 (fix) vs 0.22.45 (control), settled instrument
0.22.44 (core f01f360): band pages 73 -> 8 of 96 crossing the bottom, median band page 4.3px inside.
Worst residue: 151 (16.7), 418 (12.4), 305 (9.9), 77 (8.8) — the pitch residue, left alone by design.
But that run logged only 549/604 pages and, with settled logging, 43 pages cross the bottom of which 35 are
header-free (up to 5.7px). The 0.22.41 baseline logged mid-cycle, so it cannot attribute those 35 either way.
Control build 0.22.45 (core d01e347): old frame behaviour restored, settled QCFSWEEP kept. Same sweep script
(1.8s dwell, coverage gate >=600 pages). Sweeps: 51930839844 (0.22.44) and the control.
Attribution rule for next run: a header-free page that differs between fix and control is caused by the change;
a page that crosses in BOTH is pre-existing.

## 26 Dec 12:06 — main restored, control moved to branches (incident: control was main head)
The control commit d01e347 (frame behaviour reverted) sat on core main for ~13 minutes. Desktop caught it from CI
screenshots (604 crossing again) and refused to cut its release. Fixed:
- core main = 2d429df (fix restored; control reverted out) — this is the commit desktop/web build from.
- and8 main = e2fab9b, version 0.22.46, core-lock -> 2d429df.
- control branches: core control/frame-old @ d01e347, and8 control/0.22.45 @ 495f471.
- Nothing published from the control; no tag for 0.22.45; feed still 0.22.40.
Rule for next time: control/measurement builds go on a branch and are built from a branch push or an artifact,
never as main head. Main is the line the desktop and web editions consume.

## 26 Dec 12:16 — settled sweep, fix vs control (attribution done)
Control 0.22.45 (core d01e347, fix reverted, settled log): 600 pages.
  band 92 pages: 31 crossing, median ob -3.18, worst 598 (39.2), 600 (38.9), 359 (17.4), 553 (17.3), 255 (17.1)
  header-free 506: 11 crossing, worst 559 (24.3), 519 (17.0), 552 (16.8), 588 (16.5), 565 (16.2)
Fix 0.22.44 (core f01f360): 599 pages (missing 1, 2, 591, 596, 602).
  band 92: 7 crossing, median ob -7.14, worst 600 (41.5), 595 (35.7), 586 (24.3), 594 (19.2), 305 (12.4), 551 (7.2)
  header-free 506: 5 crossing, worst 468 (2.8), 519 (1.4), 565 (1.2), 406 (0.9), 524 (0.7)
Conclusion: band crossings 31 -> 7, median 4px more air; header-free not damaged (11 -> 5, worst 24.3 -> 2.8).
Instrument limit: page-by-page identity NOT achievable — 73 header-free pages differ >1px between the two runs,
max 100-166px, on an identical code path. The log fires 900ms after a fit and a page turn inside that window logs
the wrong DOM under the right page number. Class counts are consistent across runs; per-page identity needs the
log keyed to the DOM's own page.
Band residue = separate finding: 7 pages, 4 of them the multi-band short pages at the end (600, 595, 586, 594),
block runs to 96% of page height. Pitch problem, untouched.
Commits for desktop/web: core 2d429df (core main, and8 e2fab9b / 0.22.46). Control on branches only.

## 26 Dec 12:25 — published v0.22.47
Core 0a8d70a (band-page frame fix, all diagnostics stripped), and8 main dffb439, version 0.22.47, tag v0.22.47.
Release https://github.com/ahmed-el5hatib/sabil-android/releases/tag/v0.22.47 — draft false, author ahmed-el5hatib,
asset Sabil-0.22.47.apk 28 MB, notes print core 0a8d70a.
Verification on the 0.22.47 build (run 51933590382 artifact):
- 13-cell matrix (run 51933688793): identical to 0.22.40 on every cell.
- page 100 at 100%: frame 192..888, ink 197..896 (inside left, 8 device px right = accepted print overhang)
- page 604 at 100%: frame rows 560..1889, ink bottom 1886 -> INSIDE. Was 1869/1886 before (crossing).
Band-class numbers from the identical-layout 0.22.44 sweep: 31 -> 7 crossings, median -3.2 -> -7.1.
Open and reported: 7 band pages still cross, 4 of them the multi-band end pages (600 41.5, 595 35.7, 586 24.3,
594 19.2) — block pitch, not frame; one time-boxed cycle did not solve it, released as-is and told main plainly.

## 26 Dec 15:26 — CORRECTION: the end pages are mostly inside; the sweep overstated them
Visual check on the shipped 0.22.47 APK (script scripts/mushaf-endpages.sh, run 51953404938: open, +50s, hud
toggle, toggle back, for 600/595/305):
  604 at 100%: last line inside, border 1889 / ink 1886 (already verified from the release APK)
  595: last line clearly inside with air
  305: last line inside, tight
  600: last line TOUCHES the bottom border (border ~1810, glyph bottoms ~1815) — no air
The DOM sweep numbers (600 41.5px, 595 35.7, 586 24.3, 594 19.2) are word-BOX numbers and are inflated by the
logging race already documented; they are not visual facts. Real open item: page 600 loses ~10px of air vs web
(web reports 10.5px inside). Cold-font theory refuted: the +50s shot is identical to the open shot on all three
pages; the hud toggle does change the frame (600 -> 609..2099) but the toggle-back returns to the same state.
