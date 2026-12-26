# Per-page advance calibration: plan (not started, no code written)

## The finding this plan answers
Measured on the shipped build, md5-compared screenshots and single settled reads (see MUSHAF-AUDIT.md, 26 Dec):
- The print fills its ink box on every page compared: widest line = 0.911 to 0.928 of page width.
- Ours, at a fixed 15.2 px and as a fraction of the frame: 100 0.987, 208 0.987, 305 0.984, 551 1.015,
  77 1.027, 603 1.017, 600 1.064, 585 1.111.
- The per-page QCF font files therefore match the print's advances to different degrees (up to 9.4% wide on 585).
- The fit shrinks each page until its longest line fits, so the rendered size varies 13.7..15.3. The size spread is
  a symptom; the advance mismatch is the cause.

## Goal
Every page renders its lines at the print's own ink fractions at ONE font size (~15.2), so the fit never has to
shrink. Text size becomes constant across the book.

## Reference
No new reference is needed: lines.json already holds, per page and per row, the print's ink start and end as
fractions of page width (it is what the geometry pass uses), and blocks.json holds the vertical block. Both were
derived from the pinned print (SakinaDevGroup/mushaf-madani-cdn 7679356, light/p<N>.png, 1080x2160).

## Metric
Per page, per text row i: our_ink_width_i(at 15.2) / pageW  vs  print_ink_width_i (row[2]-row[1]).
Page verdict: max over rows of |ours - print| in fraction of page width.
Corrected = every row within 0.5% of the print, and the widest row within 0.5% of the frame.

## How many pages
All 604 must end up inside the tolerance, but only pages that deviate need a stored correction. First step is a
sample of 30 pages (spread across the book, including 585, 600, 603, 208, 305, 77, 100) to estimate the
distribution; if the deviation is smooth and small on most pages, a per-page scalar is enough.

## Mechanism (two options)
A. Offline precompute (preferred): a headless render of each page with its QCF font, at a fixed size, measuring
   each row's ink width. The web edition already renders these fonts, so a Playwright script over the 604 page
   JSONs can emit `advance.json` = {page: scalar} (or per-row) pinned like inkfix.json. No runtime cost, reviewable
   as a diff, and it can be regenerated when a font or a row changes.
B. Runtime self-calibration: measure the widest line on first render and store a per-page scalar. Cheaper to build,
   but it bakes the device's metrics into the data and hides errors instead of showing them.

## Applying the correction
The geometry pass already supports per-page horizontal corrections (dw for the right extend, dx for the block,
scaleX when the text is wider than the target). A per-page advance scalar would ride the same path: scale the
line's target width and letter-spacing together so the glyphs stay undistorted where possible, and only fall back
to scaleX where a row still overflows.

## How we know a page is corrected
- Same 8-page pixel method as today (md5-compared screenshots, per-line ink heights) plus 30 sampled pages.
- A full-book check from one settled read per page (single read 2.5 s after mount), requiring every page's rendered
  size within ±0.5% of the book size and every widest row within 0.5% of the print.
- Regression guard: the 13-cell zoom matrix and the 604/100 page screenshots must stay unchanged.

## Effort
1. Offline harness + measure all 604 pages: one cycle (the web renderer exists; the work is scripting and pinning).
2. Sample validation on device (30 pages + the 8 known pages): one cycle.
3. Full-book settled check + matrix: one cycle.
Total ~3 cycles, most of it waiting on CI, with one review point after step 1 where the distribution decides whether
a scalar per page is enough or per-row corrections are needed.

## Cost if we do not do it
Text size varies 13.7..15.3 across the book (about 10%). Pages 585, 600 and 603 are visibly smaller than 100.
The border is correct everywhere; only the size differs.
