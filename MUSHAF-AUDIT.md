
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
