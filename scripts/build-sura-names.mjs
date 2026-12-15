/**
 * sura-names.json is quran.json's sura list without the text: the phone needs
 * the names and the ayah counts to list a reciter's suras, and nothing else.
 * Regenerate with: node scripts/build-sura-names.mjs
 */
import fs from 'node:fs'

const quran = JSON.parse(fs.readFileSync(new URL('../src/shared/content/quran.json', import.meta.url), 'utf8'))
const suras = quran.suras.map((sura) => ({ n: sura.n, name: sura.name, ayahs: sura.ayahs }))
fs.writeFileSync(
  new URL('../src/shared/content/sura-names.json', import.meta.url),
  `${JSON.stringify(suras, null, 0)}\n`,
  'utf8'
)
console.log(`${suras.length} suras written`)
