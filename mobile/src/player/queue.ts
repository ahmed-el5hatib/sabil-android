import recitersData from '../../../src/shared/content/reciters.json'
import suraNames from '../../../src/shared/content/sura-names.json'
import { toArabicDigits } from '../../../src/renderer/src/lib/format'
import type { Track } from './types'

export interface Reciter {
  id: string
  name: string
  rewaya: string
  style: string
  ayahBase: string | null
  surahBase: string | null
  suras: number
}

export const RECITERS = (recitersData.reciters as Reciter[]).filter((entry) => entry.surahBase)

/** A reciter's whole mus'haf as a queue: every sura is one file on mp3quran's CDN. */
export function suraQueue(reciter: Reciter): Track[] {
  return suraNames.map((sura) => ({
    kind: 'audio',
    title: sura.name,
    subtitle: `${reciter.name} · ${toArabicDigits(sura.ayahs)} آية`,
    url: `${reciter.surahBase}${String(sura.n).padStart(3, '0')}.mp3`
  }))
}
