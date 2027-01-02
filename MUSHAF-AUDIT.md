
## 26 Dec 15:37 — page 600 probe (branch diag/page600, core 55226cf, build from branch, NOT main)
Instrument QCFP600 logs per fit pass: size, frameH, per-line rendered heights, inline style heights, tops, blockH.
Page 600 on the shipped layout:
  pass 1: size 11.73 frameH 405.4 blockH 398.4 heights all 11.7 (two 11.2) styleH all 0
  pass 2: size 11.75 frameH 405.4 blockH 398.3 heights 11.7 except the two band lines at 25 and 17.6 (styleH 25)
  pass 3: identical to pass 2
So the first pass DOES differ from the second (the band lines get their 25px height only from pass 2), but it
converges and the block ends 7px INSIDE the frame. Screenshot of the same run shows the last line above the
border with visible air. Page 600 is not a border defect.
The real deviation on band pages is TEXT SIZE: across the settled sweep, header-free pages sit at 15.24 median
(min 11.11, max 15.56) while band pages range 11.41 to 27.3, median 14.73. Page 600 renders at 11.75, about 23%
smaller than the rest of the book. The print uses one size, so this is the fidelity gap on band pages.
DOM sweep numbers for the end pages (41.5/35.7/24.3/19.2) are retired artefacts.

## 26 Dec 15:42 — the 600 contradiction: rendering is deterministic; the LOG is not
Determinism run (branch diag/page600, 3 cold launches of page 600): run1.png, run2.png, run3.png are
BYTE-IDENTICAL (md5 16e7c2051331590a79cfdc5c8d765172). The rendered page is deterministic.
The logged tail is not: run1's last QCFP600 is pass 2 with size 14.48 / frameH 499.9; run2 and run3 end on pass 3
with size 11.75 / frameH 405.4 — and all three produce the same pixels. Cause: the fit returns early when the
fitKey is already cached, so the final state need not be logged; the last logged pass can be an intermediate one.
That single fact explains every contradictory number today (the 41.5px end-page overflows, the 14.48 vs 11.75).
Pixel measurement of page 600 across three different captures (0.22.47 release, its +50s shot, and the diag build):
frame rows 469..1842, ink bottom 1826, air 16 device px (~5.7 CSS px) in ALL of them. Identical.
So: page 600 is inside its frame with air, deterministically. My 15:27 reading that the border runs through the
descenders was a misread of a 2x-scaled crop.
Rule from today: QCFSWEEP/QCFP600 tails are not evidence of the rendered state; screenshots (md5-compared) are.
Next real item remains text size on band pages (11.41-27.3 vs 15.24 on header-free).

## 26 Dec 15:45 — font size on band pages: numbers exist but the instrument that produced them is discredited
The settled sweep reports band-page sizes 11.41..27.3 vs 15.24 on header-free pages. But that sweep's per-page
numbers are log tails, and today proved log tails are not rendered state (page 600: identical screenshots with a
logged size of 14.48 in one run and 11.75 in two others). So the size spread is a LEAD, not a finding, until it is
measured off pixels on one stage.
What IS solid: page 600 renders inside its frame, deterministically (3 cold launches, md5 16e7c20...).
Next cycle: measure rendered line pitch / glyph height on 600, 603 and 100 from md5-compared screenshots on the
same build and stage. If the sizes differ, find where the fit's target diverges for band pages, then bring the
change and the reason to main (core change, needs routing).

## 26 Dec 16:05 — WHY the font size varies: the fit runs against two different page widths
Pixel measurement first (0.22.47 release APK, 8 pages, each shot twice, md5 identical per page): median per-line
ink height in device px — 100: 52.5, 77: 53.0, 208: 53.5, 551: 53.0, 305: 50.0, 585: 45.0, 603: 47.0, 600: 44.0.
So the spread is real and page-specific: 600 is ~16% smaller than 100, 603 ~10%, while 77/208/551 match 100.
Then the fit log (branch diag/page600, core de7ca3f, QCFPASS per pass: page, size, applied, inner, widest, ceiling,
frameH). In every pass applied == inner/widest, and the pages split into TWO states:
  state A: inner 250.8, frameH 413-519  -> applied 15.12-15.30   (pageH ~558)
  state B: inner 203.1, frameH 357-441  -> applied 11.41-12.36   (pageH ~441)
Page 100 only ever fitted in state A. Pages 600/603/585/77/208/305 fitted in BOTH, and for 600/603/585 the last
pass was state B, which is what those pages render at.
State B is a page 117px shorter (441 vs 558) — the stage measured during/ before the hud padding settles. So the
font size spread is not a band-page property at all: it is whichever stage height the last fit pass happened to see.
Fix direction (core, needs routing): make the fit run once the stage height is stable — transitionend on
.mushaf-full-stage plus a short settle check — instead of fitting during the padding transition. Not implemented.

## 26 Dec 16:19 — settled-fit implemented and REFUTED: output is byte-identical
Branch fix/settled-fit (core f0c1abd, and8 7682982 + 5dd8767, version 0.22.48) adds a rAF poll that waits for the
host's content height to stop changing (3 stable frames, capped at 120) and then calls layout() once.
Same 8 pages, same script, same shots twice each. Result: md5 IDENTICAL to 0.22.47 (p100 f05f4769..., p600 16e7c20...)
and identical ink heights (100: 52.5, 77: 53.0, 208: 53.5, 551: 53.0, 305: 50.0, 585: 45.0, 603: 47.0, 600: 44.0).
So the two fit states in the log (inner 250.8 vs 203.1) are NOT a transient that changes the render: the rendered
page is the same with and without the settled fit. The timing hypothesis is refuted.
What remains true: the spread is real and reproducible (600 is 16% smaller than 100). The likely mechanism now is
content-driven: the fit sets the size so the page's widest line equals the frame width, so a page whose longest
print line is long relative to our glyph advances gets a smaller size. Next measurement: per page, natural width of
the widest line at a fixed 15.2px vs the frame width — if band pages' lines are systematically wider, that is the
mechanism and the fix belongs to the glyph advance widths, not to when the fit runs.
Do not merge fix/settled-fit; it is a no-op.

## 26 Dec 16:30 — content hypothesis CONFIRMED (settled read, not a log tail)
One-shot read 2.5s after mount (QCFFINAL: font, frameW, widest line, frameH, pageH). pageH = 558 on every page,
so the paper is the same size everywhere and the two-state fit log was indeed a transient that never reaches the
screen (consistent with the byte-identical settled-fit result).
  page  77: font 14.97  frameW 254.0  widest 257.0  -> widest@15.2 = 260.9
  page 551: font 15.18  frameW 254.0  widest 257.5  -> 257.8
  page 585: font 14.09  frameW 254.0  widest 261.6  -> 282.2
  page 600: font 14.48  frameW 254.0  widest 257.5  -> 270.3
  page 603: font 15.12  frameW 254.0  widest 257.0  -> 258.4
  page 208/305: read caught the page pre-fit (font 26.0, widest 429) — widest@15.2 = 250.8 / 249.9
  page 100: no read this run.
Mechanism: the fit sets size = frameW / (widest per unit size). frameW is 254 on every page. widest@15.2 ranges
250 to 282 depending on the page, so pages whose longest line is longer at the book size shrink to 13.7-15.2.
Confirmed by arithmetic: 585 -> 254/282.2*15.2 = 13.7 (measured 14.09), 600 -> 14.3 (measured 14.48),
77 -> 14.8 (measured 14.97). Not a band property: no-header page 100 sits at 250.7, band pages 208/305 at 250,
while 585 and 600 are the long ones. So the class is "pages with a long widest line", not "band pages".
Fix belongs to glyph advances / line width, not to when the fit runs. NOT implemented.

# HEADLINE FINDING (26 Dec) — read this first
The Mushaf's text-size variation across pages is caused by the per-page QCF font files, not by the fit, the
timing, or font loading.
- The print fills its ink box on every page compared: widest line = 0.911-0.928 of page width.
- Ours at a fixed 15.2px, as a fraction of the frame: 100 0.987, 208 0.987, 305 0.984, 551 1.015, 77 1.027,
  603 1.017, 600 1.064, 585 1.111.
- So our per-page fonts are up to 9.4% wider than the print on some pages. The fit shrinks each page until its
  longest line fits (13.7-15.3px), which is correct behaviour given a too-wide font. The size spread is a symptom.
- Refuted on the way, each by test not argument: stale frame after fit (settle probe: moved=false), scrollbar,
  page shape at zoom (real, fixed in 0.22.40), timing/settled stage (settled-fit build: byte-identical output),
  font readiness (identical widths before/after document.fonts.ready).
- RULE: a log tail is a locator, never a finding. Only an md5-compared screenshot, or a single read taken after
  everything has settled, counts as evidence.
Plan for per-page advance calibration: ADVANCE-CALIBRATION-PLAN.md (not started).

## 26 Dec 16:38 — font-ready hypothesis REFUTED; print comparison gives the answer
Font readiness (branch diag/page600, core d62b4ff, QCFFINAL + QCFFONT): for 585/600/208/100 the widest-line width
BEFORE and AFTER document.fonts.ready is identical (209.2/209.2, 257.5/257.5, 257/257), fontsStatus "loaded",
famReady true. So the measurement is not taken against a fallback font. Hypothesis dead.
Also observed: every page logs QCFFINAL twice, at pageH 453 (frameW 206) and at pageH 558 (frameW 254) — the page
is laid out twice per open, and the 558 state is the one on screen. That explains the earlier two-state logs.
Print comparison (lines.json vs our measured widest at 15.2px, as fractions of the frame; print ink box = 0.912):
  page 100: print 0.999 | ours 0.987 -> ours 1.2% NARROWER than print
  page 208: print 1.001 | ours 0.987 -> 1.4% narrower
  page 305: print 0.999 | ours 0.984 -> 1.5% narrower
  page 551: print 1.001 | ours 1.015 -> 1.4% wider
  page  77: print 0.999 | ours 1.027 -> 2.8% wider
  page 603: print 0.999 | ours 1.017 -> 1.8% wider
  page 600: print 1.001 | ours 1.064 -> 6.3% wider
  page 585: print 1.017 | ours 1.111 -> 9.4% wider
So the print fills its block on every page (0.911-0.928 of the page), while our per-page QCF fonts render the same
lines up to 9% wider on some pages. The fit shrinks to fit, which is correct behaviour given a too-wide font.
The defect is in the per-page font advance widths vs the print, not in the fit, not in timing, not in readiness.

## 27 Dec 00:16 — v0.22.47 release notes corrected
The Android release body did NOT contain the four-end-pages claim (that was in the desktop notes). It was generic.
Rewrote the body only (no tag move, no commit, no rebuild): what changed (band-page frame on the measured block,
31 -> 7 pages with the last line past the bottom border, 604 inside with air at 100% and at zoom, paper keeps the
print ratio at zoom), plus one honest open item: text size varies 13.7-15.3 because the per-page QCF font advances
differ from the print (up to ~9%), the fit shrinks to fit the frame, and it is under investigation with no change made.

## 27 Dec 11:36 — advance sample, first attempt VOID (measured the line box, not the text)
Instrument QCFFIXED: at 2.6s after mount, clear inline geometry on every line, set the page font-size to 15.2px,
measure each line's word-union width as a fraction of page width. Run 52087217871, 32 pages.
It produced numbers, and they were wrong: every line on every page measured ~0.899-0.93 of the page width, including
page 604's short rows which the print has at 0.18 and 0.5. Cause: `.qcf-line` is width:100% with
justify-content: space-between, so the union of its word rects is the line box, not the text. The four pages that
"failed" (221, 604, 600, 1) were the only ones where the print's rows are short enough for the difference to show.
Fixed in core 69c3100: width fit-content + justify-content center before measuring. Re-run 52089231845.
Nothing from the first run is reported as a finding.

## 27 Dec 11:53 — advance sample, corrected run (31 pages) — numbers
Instrument QCFFIXED v2 (core 69c3100): natural text width per row at 15.2px (fit-content + centre, so it is the text
and not the line box). Run 52089231845, 32 requested, 31 logged.
Analysis on text rows only (print row width > 0.85, which drops bands and basmalas):
  best single scalar per page: 0.9943 .. 1.0410 (our glyphs are 0.6% wide to 4% narrow vs the print)
  worst-row residual after that scalar: median 1.35%, max 3.03% (page 600)
  median per-row residual: 0.74%
  pages within 0.5% with one scalar: 0 of 30 (per-row would be exact by construction)
Page 604 dropped from the analysis: only 5 text rows (short surahs), band/basmala rows are not text rows and need
their own handling. Pages 221/600 needed the filter; without it their band rows look like 250% errors.
LIMITATION of this sample: it is every 20th page plus 600 and 604, so it MISSED the known extreme pages
(585, 603, 77, 100, 208, 305, 551). The scalar range above therefore understates the real spread.
Cost estimate for the full book: ~150 pages per 60-min device job => 4 runs to measure 604 pages, plus one cycle to
generate/apply advance.json and one to verify = ~6 cycles on device. One cycle if the web agent runs the same
measurement headlessly with the web renderer, which already loads these fonts.

## 27 Dec 12:26 — full-book web data received: two problems before it can be used
1. adv-analyze.py fixed: it now implements the documented filter (print row width >= 0.85). Before the fix it
   produced 21.92% spread / 25.80% worst row; after it, 8.11% / 4.66% on the same data — matching the web side.
2. Page 572 is genuinely missing from lines.json (603 keys; blocks.json has all 604, inkfix has 572, pages/572.json
   exists). The generator scripts/qcf4-line-geometry.py deliberately skips pages that fail its quality checks, so
   572 was excluded rather than mis-keyed. Consequence in the app: applyLineGeom gets rows = null for 572 and
   returns before positioning any line, so that page renders without the print's row geometry. Separate defect.
3. The web data disagrees with the Android device measurement by ~10% on the same page:
     page 100, print widest row 0.909 of page width
     Android at 15.2px: widest 257.0 CSS on frameW 254, pageW 279 -> 0.898 of page (ratio to print 1.012)
     web at 15.2px: widest 0.812 of page (ratio to print 1.119)
   So a scalar derived from the web would over-correct Android by about 10%. Either the web measured at a size other
   than 15.2, or the two renderers lay the same QCF fonts out differently. This must be resolved before advance.json.

## 27 Dec 12:33 — the 10% web/Android gap was a unit, not a renderer (ratio test)
Method check first: the device instrument is advance boxes, same as the web — QcfPage.tsx:284-303 sets each line to
width:fit-content and centre, forces page font-size 15.2px, unions getBoundingClientRect of the word elements, and
divides by the page container clientWidth. Not ink extent. So no part of the difference was method.
Ratio test (device scalar / web scalar, documented filter on both sides: print row width >= 0.85, band and basmala
rows excluded), 30 pages, page 604 excluded (5 filtered rows on device, no web scalar):
  median 0.9294   min 0.9294   max 0.9295   spread 0.02%   outside 2% of median: 0 of 30
0.9294 = 279/300 to within 0.06%: it is the page-width ratio (Android normalised by 279, web by 300), so the two
renderers agree to 0.02% on every page in the sample. Web book data converts to Android by x 0.9294.
Correction recorded: the 257.0 CSS px previously quoted for page 100 came from a run with inconsistent
normalisation (257.0/254 frameW against pageW 279). It is withdrawn as a level reference. From the web data page 100
widest = 0.830 of 300 = 249.0px at 15.2px = 0.8925 of a 279 page, scalar 1.0341. Page 100 is not in the device
sample, so it is unconfirmed on device.
advance.json generated (web scalar x 0.9294): 599 pages, skipped 1, 2, 602, 603, 604 (fewer than 5 text rows).
Range 0.9803..1.0597, median 1.0299. Not committed: the renderer has no advance consumer yet.

## 27 Dec 12:33 — page 572 root cause and fix (branch, pending device proof)
The generator (scripts/qcf4-line-geometry.py) drops ink bands shorter than 35% of the median band height. Page 572's
surah header is a thin band that fragmented into 4, 8 and 7 rows, all dropped, leaving 14 bands against 15 lines ->
'count-mismatch' -> page excluded from lines.json -> applyLineGeom got rows = null -> the page rendered with no print
row geometry at all.
Fix: after the solid-band filter, if the count is short and there is a cluster of dropped bands above the first solid
band, merge that cluster into one band and use it. Regenerated 572 reproduces the row shape of page 128 (header
0.1431 vs 0.1440, basmala 0.2194 vs 0.2185 with identical extent 0.1093-0.8907, first text line 0.2833 vs 0.2824),
and the 15 row centres were checked against the print pixels in an overlay (all 15 on their rows).
lines.json now has all 604 keys. Core fix/qcf4-page572 (5665197), Android fix/qcf4-page572 (8e73117). Device runs
52095483209 (branch build) and 52095481015 (v0.22.47 APK) screenshot pages 571 and 572; the md5 comparison is the
only thing that will make this a finding.

## 27 Dec 12:36 — page 572 device evidence (md5-compared)
Runs 52095483209 (branch fix/qcf4-page572 build) and 52095481015 (v0.22.47 APK), both green, both screenshotting
571 and 572:
  p571 control: bfb2e6ebc8d28645e94c94d90eafbbeb in BOTH runs - identical, so the change is scoped to 572.
  p572: 0f81caa24b037a7687d263c079cb95e5 before, e1ced6635a27b1e430a5b2a06b7174cb after - different, so the page now
  receives its row geometry and renders through applyLineGeom instead of the generic fit.
LIMITATION, stated rather than papered over: the per-row match to the print was NOT measured on the device
screenshot. My screenshot row-fraction extractor kept locking onto the app chrome or the header ornament box instead
of the paper box, so no number from it is reported. Row-level match rests on the data (15 rows, overlay checked on
the print pixels, shape identical to page 128) and on page-level visual inspection of the two screenshots.
Both builds report versionName 0.22.47 (the branch does not bump the version); they are told apart by behaviour,
which is why the 571 control matters.

## 27 Dec 12:33-12:54 — advance calibration applied (option a), and what the device said
Decision: per-page font size, no horizontal scaling (glyph distortion in Arabic joins). Clamp band +/-2% around the median
scalar 1.0299; 602/603/604 given the median scalar so all 604 pages are on one rule.
Predicted rendered size from the scalars: 15.34-15.97 px, spread 4.08% (today 13.7-15.3 = 11.7%). 57 of 602 pages hit the
clamp; biggest corrections 585, 577, 592, 446, 583.
First build FAILED and the step is on the record: APK build, vite transform, MISSING_EXPORT for the three constants -
the Android app aliases ../lib/qcf4-pages to mobile/src/qcf4-pages-fetch.ts, a fetch loader in the Android repo that is
not part of the core sync. Fixed there (exports, qcfAdvance, preload, and advance.json copied into www/qcf4).
Device run 52097114821 with a QCFFIT probe proved the calibration was INERT: five pages with different scalars all
rendered at exactly 16.39 (the frame ceiling for a 13-row page) and page 100 at 16.79. Cause: geometry loads by fetch on
Android, so the first fit caches its result under fitKey while qcfAdvance is still null, and the re-fit after the file
arrives returns the cached scale. Fixed by putting the scalar into fitKey (core 3fbe511). The core-only static import
hid this completely - a change that typechecks and builds can still never reach the screen.
The before/after md5s from 52096534164 are therefore NOT evidence of the calibration and are recorded as withdrawn.
Second instrument error, caught by reading all four QCFFIT records instead of the last: QCFFIT logs after applyLineGeom,
which writes line widths from the print rows, so its "natural" width and zero gaps measure the geometry pass, not the fit
and not the justification. The apparent horizontal overflow (natural 275.4 vs frameW 269.2 on 577) is withdrawn until the
probe logs both before and after the geometry pass. Also recorded: the page lays out twice per open, at frameW 214.1 and
269.2, and the size differs with it, so any size number must name its layout.
State: core feat/qcf4-advance 3fbe511, Android feat/qcf4-advance (core-lock 3fbe511), run 52097863038 in flight.
Nothing merged or released.

## 27 Dec 13:06-13:34 — calibration verified on device, control comparison, and the unit error
Calibration landed once the page's scalar went into fitKey. Run 52097863038, pageW 298: band 16.39-17.06, pages
577/585/586/592/600 clamp to 16.39, page 100 sits at 16.79 inside the band. Earlier "inert" call was wrong: I compared
16.39 against a band computed on pageW 279 when the device page is 298.
Space cost (computed from the scalars and word counts, not from columnGap - applyLineGeom zeroes columnGap, so the
spaces come from justify-content space-between): only page 240 is clamped down, needing 0.29-0.34 px extra per gap;
56 pages are clamped up and lose 0.66-0.73 px per gap. Nowhere near the 15% threshold.
Control comparison, same 72 pages, same probe, control = main + probe only (control/adv-probe, core f6132d3, run
52100892536) vs feat (run 52099497370):
  above frame top: control 6 pages (446 453 496 507 572 582, worst 67.7 px on 572) -> after 5 pages (446 453 507 572
  582, worst 9.9). No new crossings; 496 improved out; 572 67.7 -> 2.8 (the 572 fix). The four that remain are
  identical to the decimal before and after.
  below frame bottom: 0 in both.
  left spill: median 0.7 -> 2.3, max 4.9 -> 18.8 (576). Right: unchanged, median 2.9 max 7.0.
  size: control 14.92-16.88 (13.1%) -> after 16.39-17.05 (4.0%).
UNIT ERROR, corrected: the probe's numbers are CSS px (getBoundingClientRect), not device px. The claim "nothing
crosses the page border, closest approach 19 device px" was therefore wrong and is withdrawn. Screenshots of 446, 371,
507, 274, 576 (run 52102019074, md5s in the report) show the text running up to the drawn border and touching it on
some lines, but not crossing it by anything like the 33 device px that 18.8 CSS px would be. The rect measure is
overstating on 576; the likely cause is a stale word rect from the pre-settle layout (the same double layout that logs
214.1 and 269.2 page widths on one open). Not established yet.
Open: per-column measurement against the border line for those five; the 604-page sweep with the page-box probe
(run 52101979678). applyLineGeom untouched on main's instruction.

## 27 Dec 13:40 — the cap: correct, but it switches the calibration off, and why
Parent rule applied: size = min(clamped scalar, the largest size at which the widest line still fits). Branch
fix/size-cap (core 5b8edd3, Android b7ff6b3). Run 52102709316, eight pages:
  446 16.39 -> 15.35 (left spill 13.7 -> 0.0), 371 15.50 (11.5 -> 0.7), 507 15.60 (9.1 -> 1.2), 576 15.09 (18.8 -> 3.9),
  274 16.40 (8.1 -> 0.7), 577 14.92, 600 15.54, 100 16.42. 446's picture is clean: no clipped letters, header box whole.
md5: 446 b6a456c6 (clipped) -> 2a275d95 (clean); 576 b687e1f1 -> 468c2917.
COST: size spread 14.92-16.42 on the sample = 10.0%; modelled over 604 = 9.85%, past the 7% line.
CAUSE, structural: the cap binds on every page, not only the 56 clamped ones - in all 8 sampled pages the scalar wants
more than the fit allows, and the model says 602 of 602. With the cap the calibration is inert by construction and the
sizes are today's. The print block is 0.912 of the page (lines.json rows 0.048-0.960) while our frame element is 0.903
and the drawn border is inside that, so a print-true render cannot sit inside the frame on any page. The two consistent
options: widen the frame/border to the print block (spread stays ~4%), or keep the text inside (spread ~10%, no
calibration). Reported to main as a decision, not chosen here.
Vertical untouched: 446 9.9 px and 507 7.5 px above the frame top, identical before and after - separate correction.
Note: 576 was proposed as a control that must not change; it is fit-limited too, so it changed (16.39 -> 15.09).

## 27 Dec 13:50-14:00 — the size contradiction, solved: the app's font is absolute
QCFFIT2 (run 52103955559): the fit measures the TEXT, not the line box - widest and widest-with-fit-content are identical on every
pass (426.2/426.2, 469.1/469.1, 273.0/273.0). It converges in one step to widest == frame inner (ratio 1.0000-1.0007).
Ref-15.2 measurement in the same page load (run 52104463334): ref152 is the same absolute px at pageW 238 and pageW 298
(446: 266.4 both, 577: 274.1 both, 100: 249.0 both). So the app's font size is ABSOLUTE, it does not scale with the page.
And the fit's number is a real font size: ref152 x fit/15.2 lands on frameW exactly (446 272.9 vs 273.1).
ROOT CAUSE of the whole 4-10% contradiction: I had set the calibration level to (15.2/279) x pageW, assuming the app scaled
its font with the page as the web measurement setup did. It does not. At pageW 298 that made the base 16.24 instead of 15.2,
inflating every scalar size by 6.8%, which is why the scalar always sat above the fit and the cap bound on every page.
Fixed: base = absolute 15.2 (core a9d3282), with the +/-2% clamp and the cap by the fit.
Result (run 52104899545, 8 probe pages): sizes 15.14-15.94 = 5.28% spread (was 10.3% with the wrong base, 11.7% on v0.22.47).
Cap binds on 1 page of 8 (576, by 0.2 px). Ink vs the frame: left 0.0-3.4, right 0.0-0.2; vs the page box 0.0 on every side.
Vertical unchanged: 446 8.4 px, 507 6.0 px above the frame top (frame top 0.131 -> 0.124 took 446 from 9.9 to 8.4).
md5: 446 172b37bc, 100 e79f7cab, 600 49d38d19. Open: full-book sweep on this branch, the vertical item, and the spread/zoom/
tap checks which all sit on the same geometry.

## 27 Dec 14:46-15:02 — full-book sweep, band fix, 593, and what cannot be checked here
Sweep on a9d3282 (run 52105260667), 510 of 604 pages before the job's time ran out: size 15.14-15.97 = 5.48% spread;
cap binds on 1 page; worst-record-per-page gave 35 pages with ink above the frame top, 0 below, 1 page (593) outside
the page box. The per-page-maximum overcounts because the probe logs every layout the app passes through on open -
the same page logs 0.0 and 8.7 in different records. Steady-state has to be read from a dedicated run.
Band/vertical FIX (core d78ce02): on a surah-header page the frame's top padding was blk[0] - 1.2% air, but blk[0] is
the TEXT block top and the surah band is drawn above it, so the band stuck out of the frame. Now the top clears the
band itself (blk[0] - 0.0552 x bh - 0.004). Run 52110882300: 446 8.4 -> 0.0, 507 6.0 -> 0.0, every probe page 0.0,
sizes unchanged (5.28%).
593 (run 52111437703): size 15.34 (own scalar 15.10, fit 15.63), ink 0.0 outside the page box on every side, outT 0.0.
The 19.3 px was a transient record. A page-box guard was added anyway (core 4928f83): a page is raised to the band edge
only while its ink stays inside the page box, otherwise it keeps its own scalar. It does not fire on any page today.
Geometry checks: tap-to-highlight CLEAN (page 446, tap 540,1000 -> sheet names سورة الصافات آية ٧ and the highlight sits
on the line under the tap). Two-page spread NOT CHECKED: the "صفحتين" toggle changes state (md5 differs) but the layout
stays single in portrait, and user_rotation 1 did not take on the emulator (cur=1080x2340 inside the run). Zoom NOT
CHECKED: no harness in either checkout (only player-matrix.sh, the audio matrix), and adb cannot pinch - the
one-finger swipe gave a byte-identical screenshot, which is the correct thing to report.
Open: 604 sweep on d78ce02/4928f83 with the missing pages, spread and zoom (both need a wide device profile or a manual
screenshot from the user), then main's release decision.

## 27 Dec 15:43-16:52 — book-wide numbers, spread fix, and a CI blocker
Three sweeps merged (runs 52117456582 pages 1-302, 52117462899 pages 303-604, 52121712406 the 151 missing pages),
599 of 604 pages at the settled layout (missing 1, 2 - the 8-line Fatiha pages on the short-page path - and 177, 534,
591, lost to run timing). Book-wide on fix/frame-block:
  rendered size 15.14-15.97 px, spread 5.48%, median 15.65
  cap binds on 1 page; clamp binds on 369 of 453 in the first pass (the +/-2% band is narrower than the scalar spread)
  ink outside the page box: 0 pages. Above the frame top: 0. Below the bottom: 0.
  worst horizontal: left 4.4 px (585), right 3.7 px (284)
Spread layout: the two pages each measured from the SAME host (the .mushaf-spread container), so both computed their
size from the full container and the flex row squeezed them - 199 px boxes in a 2340 px window with the height unused.
Fixed on branch fix/spread-sizing (core a6a86a3, Android 784f413) by giving each page its own wrapper
(.mushaf-spread-page, flex 1 1 0, height 100%), so each sizes from half the width and the full height. Single-page mode
does not take that path. VERIFICATION BLOCKED: three runs (52125062101, 52125305988, 52125552224) all failed at the
emulator boot step with "Unable to connect to adb daemon on port 5037", exit 127, with KVM present and the APK building
clean each time. The spread fix is built and typechecked but NOT verified on device.
Zoom still unverified: no harness in either checkout, adb cannot pinch (a one-finger swipe gives a byte-identical
screenshot), so it needs the user's manual check.

## 27 Dec 17:00-17:28 — web render of the spread, merge, 0.22.48, and the test build
Web build fallback for the spread (the CI emulator never came up): built the mobile web bundle on fix/spread-sizing
(vite, outDir android/app/src/main/assets/www), served it locally, drove it with headless Chrome over CDP at a
2340x1080 window (viewport 2340x937), full-screen mushaf, page 446, two-page mode.
  halves: two .mushaf-spread-page boxes 1165x937 each, at x=0 and x=1175
  pages: 468.5x937 on both, aspect 0.500 on both, fitted size 15.34 px on both (matches the device probe for 446)
  frame: 430.7 px wide on both (= 0.919 of page width); per-page height follows blocks.json (446 [0.1278, 0.9037] band
  page, 447 [0.1296, 0.8648])
  ink: pixel bounding box inside each page box; nothing outside except the settings gear button
  screenshot /downloads/web-spread-446-wide.png, md5 ab21cb6d501e4bb25e6cde435bfdc3e4
This is the web build of the same widget tree, not the APK on a device: it establishes the layout fix, not the Android
result. Single-page mode could not be exercised in the web build (the app restores two-page mode in a wide viewport even
on a fresh profile).
A 4th CI run (52126878226) failed identically at adb, so retrying stopped.
Merge order, settled by the core pins: frame-block first, spread after, never the reverse - 4928f83 is an ancestor of
a6a86a3, so landing spread first and frame-block after would move core-lock backwards and drop the spread fix.
Shipped: fix/frame-block merged into main (merge e9a800c), version 0.22.48 (7185396), tag v0.22.48. Release
https://github.com/ahmed-el5hatib/sabil-android/releases/tag/v0.22.48, APK 28,047,708 bytes, sha256
182114c61deeb914135d15c3a7ab3cce5bb0bbbfef49bd5ff589bad97827f42e. Release body replaced with the measured notes and the
line naming pages 1, 2, 177, 534, 591 as not measured; it states no spread change.
fix/spread-sizing rebased onto main (3313f83), the duplicated mobile fetch-loader commit collapsed as expected.
Test build for the device check: branch test/spread-0.22.49 (5d4ecd4), version 0.22.49-test / versionCode 2249, tag
v0.22.49-test, pre-release. APK 28,047,708 bytes, sha256
e63c3dd1a3c97e0ebec762cf13e657e75ce794fdc4080248f4af55bd1368e80a. Confirmed inside the APK: manifest versionName
0.22.49-test, and .mushaf-spread-page in assets/www/assets/app.js. Not verified on any device - the user's phone is the
first real render.
Open: device confirmation of the spread and of zoom (the test build covers both), and whether spread-sizing merges
after that confirmation.

## 27 Dec 17:58-18:00 — single-page mode is byte-identical across the spread fix (web build)
The one item left open from the spread work: does single-page mode move. Checked in the web build, since the emulator is
still dead. Same widget tree, same viewport, same page, two bundles:
  pre-fix  : main 7185396, core synced at 4928f83 (Mushaf.tsx has no wrapper)
  post-fix : test/spread-0.22.49 5d4ecd4, core synced at a6a86a3 (wrapper present)
Viewport 900x1457, page 446, full-screen reader, single page (spreadActive false: 0 .mushaf-spread, 0 halves in both).
  screenshot md5 identical: 297f0d94729b3dc9ad35b8dcabed2df7 in both
  page box 728.5x1457, aspect 0.500, fitted size 15.34 px - identical
  frame 668.11x1237.2 at 119.25,98.5 - identical; ink 117.75..788.75 x 161.69..1289.14 - identical
So in the web build the spread branch changes nothing outside two-page mode. This is the web build, not the APK on a
device; the device confirmation is what the parked test build is for.
Parked on 27 Dec: the user is on his paper work and asked for nothing app-related now, so the phone test waits and
fix/spread-sizing stays unmerged. The 0.22.49-test pre-release remains available for when he picks it up.

## 28 Dec 08:02-08:09 — parity with desktop 0.49.71: city clock in adhkar and worship log
Desktop fixed two places where the device clock was used instead of the city clock (core commit 77a199d, shipped in
v0.49.71). Checked the Android edition for both.
1. Default adhkar category + greeting line (Adhkari.tsx). Android DID read the device clock: mobile/src/App.tsx rendered
   <Adhkari categories={adhkar} /> with no cityTimeZone, so defaultCategoryForHour() and timeGreeting() both used
   new Date().getHours() on the device. Desktop passes cityTimeZone={cityTimeZoneFor(state.settings)}. Fixed by passing
   the same prop; commit 01529a7, merged d243d63.
2. Worship-log window 7/30/90/all (PrayerHistory via Salati). Android was ALREADY correct and needed nothing: Salati
   computes cityTz = cityTimeZoneFor(settings) itself (core Salati.tsx:210) and passes cityTimeZone to PrayerHistory
   (core Salati.tsx:884), which builds the window from cityWallDate(new Date(), cityTimeZone). Same core component as
   desktop, so the two editions agree by construction.
Clock rule, identical in both editions because it is the shared function: city set -> city timezone wins; GPS location
with no city -> no timeZone, so the device clock wins; no city at all -> PRAYER_CITIES[0], Cairo.
Runtime check in the web build of the same widget tree, device clock pinned to Pacific/Honolulu (20:00) with the city
set to Cairo (08:06): before the fix the default category was «أذكار المساء» (device clock), after it «أذكار الصباح»
(city clock). Screenshots /tmp/adh_pre.png (md5 147fe95a57ca4364624ab355f334bc3d) and /tmp/adh_fix.png (md5
83b37a51b2d1a00ade5e7c2e1da93c15). Not a device check.
Shipped as 0.22.50: https://github.com/ahmed-el5hatib/sabil-android/releases/tag/v0.22.50, APK 28,051,804 bytes,
sha256 ce6beed8db062a3667b646d077d6f9e701449a6523a5c6d3b8eae94e6a5e59e6. Confirmed in the shipped bundle: manifest
versionName 0.22.50, and app.js carries 8 occurrences of cityTimeZone against 7 in 0.22.48 - the extra one is the new
Adhkari prop. Not messaged to the user: Sabil output is parked while he is on his paper.
Open observation, not clock-related: desktop also passes initialCategory={adhkarCategory} to Adhkari, Android does not,
so a remembered adhkar category is honoured on desktop but not on Android.

## 28 Dec 08:10-08:17 — adhkar initial category: Android now honours the request (0.22.51)
Desktop passes initialCategory={adhkarCategory ?? undefined} to Adhkari, where adhkarCategory is set by onOpenAdhkari(category)
from Salati ('after-prayer', the post-prayer button) and from a Landing nudge (a.categoryId). It is session state, not a
stored preference: Adhkari persists only the adhkar log and the tasbih store, never the active category.
Android dropped the argument at both call sites (onOpenAdhkari={() => setTab('adhkar')}) and passed no initialCategory, so
Adhkari always fell through to the clock default and the request was silently discarded. Fixed in mobile/src/App.tsx:
added the adhkarCategory state, forwarded the category from Salati and Landing, and passed initialCategory to Adhkari.
Commit 7404a17, merged 6aad024, released 0.22.51.
Precedence: Adhkari's own initializer is initialCategory && categories.some(...) ? initialCategory : defaultCategoryForHour(...),
so the requested category wins over the clock default by construction, in the shared component both editions use.
Log day keys re-checked after the change: loadAdhkarLog and loadTasbih still key on dateKey(new Date(), cityTimeZone) ->
cityDayKey, i.e. the city day. The category is not part of either key, so 0.22.50's city-day behaviour is unchanged.
Verified in the shipped APK: manifest versionName 0.22.51, and app.js has 4 occurrences of initialCategory: against 3 in
0.22.50 - the extra one is the Adhkari call site. Release https://github.com/ahmed-el5hatib/sabil-android/releases/tag/v0.22.51,
APK 28,051,804 bytes, sha256 c5310f4e22a2c76b27289e3f813094ce6986350ba0e61e90f5e2f21bce46fc24.
Runtime attempt in the web build (Honolulu device clock, Cairo city, clicking the landing adhkar nudge): both the pre-change
and post-change bundles opened on «أذكار الصباح», so that click did not discriminate and is not evidence either way; the
claim rests on the prop wiring plus the shared precedence rule. Not device-verified.

## 28 Dec 12:27-12:31 — write-path day fix shipped: Android pin moved to desktop 0.49.72 (0.22.52)
Shared fix (sabil-app): stats.ts recorders take the day explicitly and throw on anything that is not YYYY-MM-DD
(requireDay), computeWorshipSummary takes the city timezone and builds the 28-day window from cityWallDate once, keying
each cell with cityDayKey. Branch fix/stats-city-day cc28f02 + 7b0c365. The desktop agent then landed 060883a (Adhkari x2,
Duas, Player + prop) and released 0.49.72 at 328535d.
Android pin moved to 328535d via sync-core --update (705 files), and the Android Player line went in the same commit:
mobile/src/player/Player.tsx takes cityTimeZone and calls recordListenSeconds(dateKey(new Date(), cityTimeZone), 15),
mobile/src/App.tsx passes cityTimeZone={cityTimeZoneFor(state.settings)}. Commit 474623f, merged into main 06eb8ad (that
commit concluded the merge, so it carries the merge parents and the version bump).
Release 0.22.52: https://github.com/ahmed-el5hatib/sabil-android/releases/tag/v0.22.52, APK 28,047,610 bytes, sha256
0391bc0e6d53971b58a99c2b7f0b4c3dbb40107e69f41638ffa29de4cf8791d0. Verified in the file: manifest versionName 0.22.52,
and the new guard string «يوم غير صالح» present in app.js (absent in 0.22.51), initialCategory still 4 occurrences.
The two-midnights defect, stated correctly: writes and the summary/heatmap were on the device day, the log window and the
adhkar counters on the city day - two different midnights, nothing on screen saying which was right. Now all on the city's.
Not device-verified. Sabil output stays parked (the user is on another project).
Note: two fetches in this worktree failed with "inflate: data stream error" on a remote pack during the release; a later
fetch succeeded and git fsck shows only dangling objects, so nothing local is corrupt.

## 29 Dec 06:40-06:44 — city midnight exported for the desktop widget, and a DST bug in it
Desktop needed the city's midnight instead of its own inverse of cityWallDate, for the adhan widget (syncDeviceAlarms in
src/renderer/src/lib/adhan-engine.ts reads todayKey, dayStartMs/tomorrowStartMs and toHijriDate off the device clock, so a
phone in another timezone shows the wrong day's prayers and the wrong Hijri date). sabil-app main cf8bc0d:
- exported cityDayStartMs(cityDay, timeZone);
- added cityDayStartInstant(now, timeZone) -> { dayKey, dayStartMs, nextDayStartMs }, tomorrow computed from the next city
  wall day, never +86400000;
- tests/city-day-start.test.mjs (Cairo/Honolulu split at 22:30Z, and the London 2027-03-28 23-hour day).
Bug found while exporting: cityDayStartMs subtracted the offset at 12:00 on the day from midnight, which is wrong on a DST
transition day - London 28 Mar 2027 came out as 2027-03-27T23:00:00Z instead of 00:00Z, an hour early, so
buildUpcomingAlarms scheduled that day's alarms an hour early, on Android too. Fixed by solving for the instant whose city
wall clock reads 00:00, iterating the offset at the candidate instant until it settles; non-DST days unchanged.
Suite 194/194. Not released to Android yet - that needs a pin move past 328535d, which is the parent's decision.

## 29 Dec 06:45-06:52 — Android pin moved to cf8bc0d, 0.22.53 shipped the DST fix
core-lock.json now pins cf8bc0de5c0ff4ea0f8101d601291231db0bc689 (sabil-app main: the cityDayStartMs export,
cityDayStartInstant, and the DST-correct midnight). Sync verified 705 files; the CI "sync & verify single-source core"
step passes, which is what guarantees the APK carries that exact core.
Release 0.22.53: https://github.com/ahmed-el5hatib/sabil-android/releases/tag/v0.22.53, Sabil-0.22.53.apk, 28,047,610
bytes, sha256 cc922e347e203778e2193c200e6887b0417eb2c8c0189ada9b3e3807560b702c. Verified in the file: manifest
versionName 0.22.53, and the web bundle differs byte-wise from 0.22.52 while still carrying the stats guard string.
User-visible change: on a DST transition day the city day was computed an hour off, so alarms fired an hour early or late.
Ordinary days are unchanged. No mushaf or adhkar change in this release.
Not device-verified. Sabil output stays parked; versions to surface when he picks it up: 0.22.50 (city clock in adhkar),
0.22.51 (requested adhkar category), 0.22.52 (city day for all activity counters and the heatmap), 0.22.53 (DST day).
Note: the audit worktree's git fetch keeps failing on one remote pack ("inflate: data stream error"); merges are concluded
manually there and every push succeeds. Worth a re-clone if it spreads.

## 30 Dec 09:16-09:29 — four Android screens were still on the device day (0.22.54)
Method: diffed the props passed to every shared component between desktop App.tsx and Android App.tsx, then checked each
component's own use of cityTimeZone.
Found: Mushaf, Duas, Home and Library never received cityTimeZone on Android, so the core components fell back to the device
day. That made 0.22.52's headline (page reads and counters on the city day) untrue on Android - the recorders required the
day, but three of them were handed the device day. Fixed in mobile/src/App.tsx (four prop passes); commit ff1df22, merge
e72f50b.
Also found: the wird streak is device-day in BOTH editions (Android mobile/src/api.ts:472/477, desktop
src/main/index.ts:908/912, both streak(data, dateKey())). Android fixed to dateKey(new Date(), cityTimeZoneFor(loadSettings()));
the desktop lines are routed to the desktop agent. Desktop App.tsx also lacks cityTimeZone on Home and Library - routed.
Evidence, same page and same device clock, two bundles: device pinned to Pacific/Honolulu (29 Dec 21:00), city Cairo
(30 Dec), page 446, activity store read from localStorage - before: days ["2026-12-29"]; after: days ["2026-12-30"].
Release 0.22.54: https://github.com/ahmed-el5hatib/sabil-android/releases/tag/v0.22.54, APK 28,047,610 bytes, sha256
08f4070ab5b59db622e9b903479253dd872d5f39bcb3ae658324c94f9b2afae7. Verified: manifest versionName 0.22.54, cityTimeZone
prop occurrences 18 -> 22. Pin unchanged cf8bc0d. Not device-verified.

Correction to the entry above, 30 Dec 09:44: the claim that desktop App.tsx lacks cityTimeZone on Home and Library is
WITHDRAWN. In the tree I actually diffed (328535d) desktop App.tsx has <Home ... cityTimeZone={cityTimeZoneFor(state.settings)}
at lines 542-549 (the prop on line 548) and <Library cityTimeZone={...} /> on line 591, and 95fd77c ("صلاتي: بطاقة المشاركة
كمان بتاخد توقيت المدينة") is an ancestor of 328535d. Root cause of the false positive: the comparison script found the end of
a JSX tag by balancing '<' and '>', and an arrow-function prop (onShare={() => ...}) contains '>' - so the tag was cut short
at the first arrow prop and everything after it, including cityTimeZone, was invisible. That is why Home showed only the four
props before onShare. For Library I misread my own output, which had reported desktop Library as ['cityTimeZone'].
The Android findings stand and were re-checked against the pre-fix commit 42f7fb3 by reading the tags directly: <Mushaf>
(409-415), <Home> (453-459), <Duas> (490) and <Library> (493-496) all lacked cityTimeZone, and the page-read runtime test
moved the written day from 2026-12-29 to 2026-12-30 with only the prop changed. 0.22.54 is unaffected.

## 31 Dec 09:50-09:56 — widget city day shipped to Android (0.22.55), and a whitelist trap
Parity check of desktop main against the Android pin: nothing changed in src/shared between cf8bc0d and 7445e4c, but
6a29955 rewrote the Android widget payload (adhan-engine.ts now delegates to the new widget-summary.ts, using the city day,
city prayers and city Hijri via cityDayStartInstant). Android's MainActivity.updateWidgetSummary (line 1317) and its
syncDeviceAlarms call make that path live, so the device-day widget was a real Android defect that the pin predated.
Pin moved to 7445e4cba3ba4736ffac9ca889e9b594535ea0c4 (desktop 0.49.74). Release 0.22.55:
https://github.com/ahmed-el5hatib/sabil-android/releases/tag/v0.22.55, APK 28,047,610 bytes, sha256
599320b4ce8bb7ac242c3028a4c0c7511ea50ff3a336920c6ab50f2a0d6d6a6e. Manifest 0.22.55, bundle differs from 0.22.54.
Whitelist trap found before it shipped: adhan-engine.ts is synced, widget-summary.ts was not, so the synced core had an
import to a missing file and the Android build would have failed while sync --check still passed. Added the file to
CORE_FILES in scripts/sync-core.mjs; sync is now 706 files and CI's verify step passes. A new file imported by a
whitelisted one needs a whitelist edit and nothing warns you.
Device: dispatched mobile-verify run 52926913481 (mushaf-cap.sh on main). It passed the point where the previous four runs
died at adb and was still inside the boot/verify step at 09:56 - hopeful, not a result; a wake collects it.

## 31 Dec 10:04-10:12 — device is back: 0.22.55 installs, renders, and the city clock wins on the device
Run 52926913481 (mobile-verify on main, mushaf-cap.sh): success, 0.22.55 installed (versionName read from the device),
failures file empty, ten pages captured. Page 446 at 1080x2340 renders correctly - surah band inside the frame, frame on
the print block, nothing outside the page box; md5 26bb1764d88de289c56e9c2a2d98f600. First device render since 27 Dec.
Run 52928839402 (check/device-cityday): device timezone forced to Pacific/Honolulu, verified from the device
("Wed Dec 30 22:10:46 HST 2026", TZ Pacific/Honolulu) while Cairo was 31 Dec 08:10.
- Adhkar opened on «أذكار الصباح» (md5 e9be153274fb796af4cbd29ea2b79b71). By the device clock it was 22:10 = sleep;
  morning is only reachable from the city clock.
- Home showed «الخميس ٢٢ رجب ١٤٤٨ هـ» (md5 8600afd3f30c32a32710827d4c007975). Device day 30 Dec is 21 Rajab; 22 Rajab is
  the city's 31 Dec.
So the city clock is proven on the device for 0.22.50 (adhkar default) and the Home Hijri of 0.22.54, on the shipped 0.22.55.
Trap worth remembering: `adb shell setprop persist.sys.timezone` alone does not move the app's clock - the first attempt
reported HST from `adb shell date` while the status bar and Hijri were still Cairo, which would have been a false pass.
scripts/mushaf-cityday.sh now also sends android.intent.action.TIMEZONE_CHANGED and `service call alarm 3`.
Still not device-verified: counters across a city midnight (write before / read after the boundary), the home-screen widget
itself, the two-page spread (parked, unmerged) and zoom.

## 31 Dec 11:22-11:30 — city-midnight rollover proven on the device; token rotation scheduled
Device (run 52939515267, 0.22.55): device TZ UTC, clock moved by hand to 21:58 UTC (Cairo 23:58) and then 22:02 UTC
(Cairo 00:02), a page read and the home screen captured on each side.
- Cairo 23:58: «الخميس ٢٢ رجب ١٤٤٨ هـ» + «يوم الخميس» nudge; md5 2b8a5447ca7bf2df0a2e4630ad6e3764
- Cairo 00:02: «الجمعة ٢٣ رجب ١٤٤٨ هـ» + «يوم الجمعة · سورة الكهف»; md5 eddc6cc5c82493f92fb2c9835dc49323
The device was on UTC, so a device-clock day would have flipped at 02:00 Cairo; it flipped at the city's midnight. Hijri day,
weekday and nudge moved together. Not proven: the numeric pages-today counter (below the fold, not scrolled), the home
widget, the parked spread and zoom.
Process trap: the first attempt looked like a pass (empty failures file) but the screenshots were the launcher with a
notification-permission dialog - the app never opened. scripts/mushaf-midnight.sh now grants POST_NOTIFICATIONS and asserts
the app is in the foreground before the first capture. Lesson: the failures file records what the script checked, not
whether the screen shows the app.
Token: the classic PAT in /tmp/ghtoken expires 2027-01-21 23:07:32 UTC (scopes repo, workflow, account ahmed-el5hatib).
A one-shot wake on 14 Jan 2027 rotates it through the cloud browser (his saved GitHub login + vault password for the
confirmation step), verifies the new token, deletes the old, and reports both as account actions.
Parity: sabil-app main unchanged since 7445e4c, so Android is at parity with desktop 0.49.74.

## 1 Jan 10:21-10:37 — device checks: spread fix REFUTED on device, counter half-proven
Spread: same window (wm 2340x1080, density 420, page 446, same two-page tap) on two builds.
- 0.22.55 (no fix): two pages each about a fifth of the screen height, large side margins (base-spread-446.png).
- 0.22.49-test (fix): identical layout and page size (spread-wide-device-446.png). The APK really carries the wrapper and
  the rule mushaf-spread-page{flex:1 1 0; height:100%; min-height:0} - checked in its app.js - so the change is present and
  has no effect on the device. The web render that looked full-height had a definite 937 px stage height; the device spread
  container apparently does not, so height:100% resolves to auto. Hypothesis, not yet confirmed. Branch stays unmerged.
Counter: c2-before.png shows the mushaf header at Cairo 23:58 as «صفحة ٤٤٧ من ٦٠٤ · قرأت اليوم ١ من ٤». The after-capture
failed twice from my own scripting (full-screen mode hid the header; then a tap meant for «خروج» hit the menu button and the
drawer covered it). Run 53113886970 in flight, wake set.
Not tested: zoom (adb cannot pinch; the font-size control is behind the overflow menu) and the home-screen widget (needs a
launcher widget host). Parity unchanged at sabil-app 7445e4c.
Process lesson: a device layout claim needs the device; a web build with a definite viewport height can pass a layout that
the device fails. My earlier "structurally fixed" wording overstated the web evidence.

## 1 Jan 10:38-10:45 — spread: the missing stylesheet, and a definite height that overshoots
Root cause of the "fix" doing nothing: the wrapper div was committed (a6a86a3) but the CSS rule for .mushaf-spread-page
existed in no source file - it was in the built bundle but not in any .css in either repo. A fresh build therefore had the
div and no styles.
Branch sabil-app fix/spread-height d1f29e0 (wrapper re-applied on current main) + mobile.css in sabil-android
test/spread-height 33dba37:
  .mushaf-spread { position: absolute; inset: 0 }        /* definite height from the stage box */
  .mushaf-spread-page { flex: 1 1 0; min-width: 0; min-height: 0; display: flex; align-items: stretch;
                        justify-content: center; height: 100% }
Device run 53114669917 at 2340x1080, page 446, two-page mode: the pages now take the full stage height instead of a fifth
of the screen (height-spread-446.png vs base-spread-446.png) - the definite-height hypothesis was right about the cause -
but each page is wider than half the stage, so both overflow and the text is clipped behind the bars. Not fixed.
Next step identified, not applied: size the page by the height it now has while keeping the print aspect
(.mushaf-spread-page > .qcf-page { height: 100%; width: auto; aspect-ratio: 1 / 2 }).

## 1 Jan 10:45-11:13 — the spread's two real causes, and the counter's half-value
Run 53115563642 (spread-probe.sh, test/spread-height): the APK really carries mushaf-spread-page{flex:1 1 0;
height:100%;min-height:0} but NOT the aspect rule, so the earlier byte-identical frame was explained. Run 53115993054
put the full rule in the bundle (aspect-ratio:1/2;width:auto;max-width:50%) and the screenshot came back
BYTE-IDENTICAL to the previous one (f6845bd047a75b0e1d86e43268a07139). The rule reached the screen and did nothing.
Two separate causes, both found on the device:
1. flex:1 1 0 sizes the width as the flex main size, so aspect-ratio on a flex item has no say.
2. position:absolute; inset:0 resolves against the stage's padding box, so the wrapper ignored the
   .mushaf-full-stage.hud-open padding (92 top / 104 bottom) that exists to keep content clear of the bars. That is
   why the pages were clipped behind the top bar and the player.
Run 53117112604 (commit e505d06, mobile.css only): the spread became a normal flex item filling the stage content
box, pages flex:0 0 auto with height:100% and the ratio on the wrapper. Device: two pages, both fully visible, ink
top 298 vs bar bottom 125, ink bottom 803 vs player top 823, no overlap (md5 6e287a11336fa762f2928b40749da3ed).
Counter: run 53117821033 (count-back.sh) - the before value was read at Cairo 23:58 on page 447: «صفحة ٤٤٧ من ٦٠٤ ·
قرأت اليوم ١ من ٤». The after capture failed again: `adb shell input keyevent 4` leaves the app for the launcher, and
a tap meant for «خروج» at (949,67) misses in full-screen mode (the button sits at ~(969,200) there).

## 1 Jan 11:14-11:41 — ratio chase: four CSS variants, identical pixels, then CDP named the real cause
Told to use the print ratio 1400/2017. Applied on the wrapper (c7f7aaf): run 53117878879 - frame 200x351, aspect
0.570. Then display:block (d021677): run 53118474840 - frame 171x302, aspect 0.566. Then absolute inset:0 with the
92/104 padding plus block (1d9691a): run 53118801895 - frame 200x351 at the SAME columns as the ratio run. Then no
flex at all, inline-block pages (2d3abf2): run 53119130603 - identical again. Four mechanisms, one number.
Stopped guessing and measured the real layout: enabled WebView debugging on the TEST branch only and read the layout
over CDP from inside the page (scripts/layout-probe.sh, scripts/cdp-dump.mjs).
QcfPage.tsx line 35: `const PAGE_RATIO = 1080 / 2160`, and lines 177-182 set width and height as INLINE styles from
the host element's box. So no CSS aspect-ratio on the page or on any wrapper can change the page box: the JS has
already decided it. The 1400:2017 in styles.css is a comment about the print images' pixel size, not the code.
CDP numbers with the page filling the stage content box: vw 892, vh 364, dpr 2.625; stage 892.2x364.2 with padding
92/104; page 84x168 (0.5); pages at x 357.1 and 451.1, 10px apart, y 92.1 to 260.1. Both pages exactly between the
bars, nothing clipped. Raised the PAGE_RATIO question to main; told to leave PAGE_RATIO alone, since single-page mode
already uses it and changing it would touch desktop, web, Android and every fitted font.
One more device finding: QcfPage also sets `margin: auto` inline, which inside a flex container pulled the two pages
to opposite edges (nowrapper-spread-446.png). Fixed with `margin: 0 !important` on the page.

## 1 Jan 11:50-12:01 — 0.22.56 released: one Android file, no core change, no pin move
The core wrapper turned out to be unnecessary, so nothing in sabil-app was touched and the pin stayed at 7445e4c.
The whole fix is mobile/src/mobile.css: .mushaf-spread gets position:absolute; inset:0; box-sizing:border-box;
padding 92/104 + safe-area; display:flex with centering and a 10px gap; and .mushaf-spread > .qcf-page gets
flex:0 0 auto and margin:0!important.
Release trap hit and fixed: the local merge failed on a corrupt object, so the first v0.22.56 tag landed on the OLD
main (no fix) and started a release build. Cancelled run 53121781198, deleted the tag before anything published,
fast-forwarded main to 25071d7 (fix + version bump), re-tagged on 25071d7. Published 0.22.56, author ahmed-el5hatib,
asset Sabil-0.22.56.apk. The released APK was opened and its bundle checked for both rules.
Device proof on the released APK (run 53121976964, apk_url = the release asset, versionName 0.22.56): page 84x168,
x 357.1/451.1, y 92.1-260.1; spread screenshot md5 a7253e2f3a098f5380782eb639c27487 - byte-identical to the verified
test build.
Single-page mode (run 53122539264, same released APK): the mode button is «صفحتين», not «ورقى» («ورقى»/«أبيض» is the
paper toggle; tapping it changed the paper to white and left the mode alone). With the mode toggled, single page
renders one page whose box is 84.6 CSS wide - the same size as each spread page - and toggling back reproduces the
exact verified spread md5. The change only matches .mushaf-spread* selectors, which single-page mode never renders.
Still open: the after-midnight counter value, the home-screen widget, and zoom.
