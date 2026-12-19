import type { RecitationEdition } from '@core/src/shared/types'
import recitersData from '@core/src/shared/content/reciters.json'
import suraNames from '@core/src/shared/content/sura-names.json'
import { count } from '@core/src/shared/numerals'
import type { Track } from './types'

export type Reciter = RecitationEdition

export const RECITERS: Reciter[] = (recitersData.reciters as Reciter[]).filter((entry) => Boolean(entry.surahBase))

export const SURA_NAMES = suraNames as Array<{ n: number; name: string; ayahs: number }>

export function suraTrack(reciter: Reciter, sura: { n: number; name: string; ayahs: number }): Track {
  const entry = reciter.tracks?.find((t) => t.sura === sura.n)
  const name = entry
    ? entry.file
    : reciter.surahPattern === 'plain'
      ? String(sura.n)
      : String(sura.n).padStart(3, '0')
  const url = `${reciter.surahBase}${name}.mp3`
  return {
    kind: 'audio',
    id: `audio:${url}`,
    title: sura.name,
    subtitle: `${reciter.name} · ${count(sura.ayahs, true)} ${sura.ayahs >= 3 && sura.ayahs <= 10 ? 'آيات' : 'آية'}`,
    url
  }
}

/** Build the sura queue for a reciter (only suras expected for their edition). */
export function suraQueue(reciter: Reciter): Track[] {
  // مجموعة مختارة (partial): الطابور بيتحدد بالسور المتاحة بس، مش ١..١١٤،
  // فمفيش «السورة التالية» لسورة مش موجودة.
  const list = reciter.tracks?.length
    ? reciter.tracks.map((t) => SURA_NAMES.find((s) => s.n === t.sura)).filter((s): s is { n: number; name: string; ayahs: number } => Boolean(s))
    : SURA_NAMES
  return list.map((sura) => suraTrack(reciter, sura))
}
