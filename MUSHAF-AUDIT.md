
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
