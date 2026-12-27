# Advance measurement: spec for a headless full-book run

Purpose: measure, for all 604 pages, how wide our rendered text is against the print's own row widths, so we can
decide whether one scalar per page brings the text size to one value across the book.

## What to measure
For each page, with the page rendered by the web renderer (it loads the same per-page QCF fonts):

1. Set the page container's font size to exactly `15.2px` (the book size the Android fit converges to on clean pages).
2. For every line element, set `width: fit-content` and `justify-content: center` so the measured box is the
   natural text width and not the full-width flex row. Do not leave `space-between` in place: with it, every line
   measures the line box and every page looks identical. (This is the bug that voided our first device sample.)
3. Measure the union of the line's word rectangles: `max(right) - min(left)`.
4. Divide by the page's `clientWidth` to get a fraction of page width, which is the same unit the print data uses.

Output one JSON object per page:
`{"page": <int>, "pageW": <float>, "rows": [[<lineIndex>, <fraction>], ...]}`

## Reference data (already in the repo)
- `src/shared/content/qcf4/lines.json`: per page, per row `[centerY, inkStartX, inkEndX]` as fractions of page
  width. The print's row width is `inkEndX - inkStartX`.
- `src/shared/content/qcf4/blocks.json`: per page vertical block, not needed for this measurement.
- Row indices in `lines.json` match the DOM line order for full pages. Band rows (surah header) and basmala rows
  are NOT text rows: the print gives them widths around 0.15 to 0.6 and our measurement of them is not comparable.

## Analysis
`scripts/adv-analyze.py` (in this repo) takes the JSON lines and reports:
- the best single scalar per page (minimax over the page's text rows),
- worst-row and median-row residual after that scalar,
- the ten worst pages,
- and it filters band/basmala rows out of the text-row analysis (print width > 0.85).

## Must include
All 604 pages, and explicitly these eight, which the device sample missed and which are the known extremes:
585, 603, 77, 100, 208, 305, 551, 600.

## Page 604
Handle separately. It has three surah bands and three basmalas and only five text rows, so the row metric does not
describe it. Report its rows raw, with the bands and basmalas marked, rather than a scalar.

## Acceptance numbers to report
1. The scalar range across all pages.
2. Worst-row residual after the best scalar: median across pages, and the maximum.
3. Median row residual after the best scalar.
4. The ten worst pages with their values.
5. Any page whose residual is beyond what the existing justification can absorb (the geometry pass already sets
   each row's target width to the print's row width, so small natural-width errors are absorbed; large ones are not).

## What this is not
No data file is produced for shipping, no code is changed, nothing is applied. Measurement only.
