# Numbers in Arabic, in this app

Two different things, two different rules. Deciding which one applies is not a
judgement call:

**Positions and identifiers keep digits.** A page number, an ayah number, a
version, a date, a code length: «صفحة ١٢٢–٢٤٢»، «نسخة 0.10.0»، «الآية ١٥».
He compares and scans these, and digits are what makes that possible.

**Counts in a sentence are written out when they contain a five.** In
Arabic-Indic numerals ٥ is a closed circle and reads as ٠ at body size, so
«٥ دروس» reads as «٠ دروس». Counts therefore go through `count()`, which
spells the number out only when it would show a five: «خمسة دروس»،
«خمسة وأربعون آية». Every other count keeps its digits.

**One sentence, one style.** If one number in a sentence is written out, the
others in that sentence are written out too: «خلصت ثلاثة من ثلاثة · يوم واحد
ورا بعض»، not «خلصت ٣ من ثلاثة · ١ يوم».

**Gender follows the counted noun.** نسخة، صفحة، آية are feminine; درس، حرف،
جزء are masculine. `countWords(n, true)` gives «ثلاثمئة وواحدة»، and
`countWords(n)` gives «ثلاثمئة وواحد».

**The unit appears once.** «خمسة وأربعون آية بآية» — the number carries no
unit, the sentence carries it once.
