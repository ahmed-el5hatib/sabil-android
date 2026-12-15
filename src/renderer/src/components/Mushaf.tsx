import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { arabicError, count, countWords, toArabicDigits } from '../lib/format'

interface Sura {
  n: number
  name: string
  ayahs: number
  start: number
  type: string
}

interface PageAyah {
  number: number
  sura: number
  aya: number
  text: string
}

interface PageData {
  page: number
  juzLabel: string
  ayahs: PageAyah[]
  headers: Array<{ sura: number; name: string; firstAyah: number }>
  lastPage: number
  bookmarks: number[]
}

interface Meta {
  suras: Sura[]
  juzs: Array<{ n: number; start: number }>
  pages: Array<{ n: number; start: number }>
  pageCount: number
  source: { text: string; meta: string; url: string }
}

interface Match {
  number: number
  sura: number
  aya: number
  text: string
  page: number
}

const PAGE_LINES = 15

/** The ayah marker print puts at the end of every verse. */
function marker(n: number): string {
  const digits = String(n).split('').map((d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])
  return `\u06DD${digits.join('')}`
}

/**
 * One Madinah page: fifteen lines, filled from the top, justified like print.
 * The page boundaries are Tanzil's; the breaks inside the page are ours, so
 * this is not a claim of a pixel match to the printed copy.
 */
function PageView({ data }: { data: PageData }): React.JSX.Element {
  const box = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState(22)

  /**
   * The page is fifteen lines and it fits the window: the type is sized from
   * the height available, so the page number at the foot is on screen and
   * nothing has to be scrolled to read a page.
   */
  useEffect(() => {
    const element = box.current
    if (!element) return
    const fit = (): void => {
      const available = element.clientHeight
      if (!available) return
      // The size at which fifteen lines fill the page exactly. A short page,
      // like the Fatiha, is set larger, the way print sets it.
      const fill = available / PAGE_LINES / 2.05
      let candidate = Math.min(34, fill * 2.2)
      element.style.fontSize = `${candidate}px`
      while (element.scrollHeight > available + 1 && candidate > 12) {
        candidate -= 0.5
        element.style.fontSize = `${candidate}px`
      }
      setSize(candidate)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [data.page])

  const blocks = useMemo(() => {
    const out: Array<{ kind: 'sura'; name: string } | { kind: 'ayah'; item: PageAyah; head: string; tail: string }> = []
    const headerAt = new Map<number, string>()
    for (const header of data.headers) headerAt.set(header.firstAyah, header.name)
    for (const item of data.ayahs) {
      const name = headerAt.get(item.number)
      if (name) out.push({ kind: 'sura', name })
      const cut = item.text.lastIndexOf(' ')
      const head = cut > 0 ? `${item.text.slice(0, cut)} ` : ''
      const tail = cut > 0 ? item.text.slice(cut + 1) : item.text
      out.push({ kind: 'ayah', item, head, tail })
    }
    return out
  }, [data])

  useEffect(() => {
    const dump = (window.sabil as unknown as { dump?: boolean }).dump
    if (!dump) return
    const id = window.setTimeout(() => {
      const page = box.current
      if (!page) return
      const items: Array<{ top: number; left: number; label: string; attached: boolean }> = []
      let detached = 0
      for (const ayah of Array.from(page.querySelectorAll('[data-ayah]')) as HTMLElement[]) {
        const markerEl = ayah.querySelector('[data-marker]') as HTMLElement | null
        if (!markerEl) continue
        const box = markerEl.parentElement
        const attached = Boolean(box && box.classList.contains('nowrap') && (box.textContent ?? '').length > (markerEl.textContent ?? '').length)
        if (!attached) detached++
        const markerRect = markerEl.getBoundingClientRect()
        const boxRect = box?.getBoundingClientRect() ?? markerRect
        // A marker that shares its unbreakable box with the last word can only
        // be on that word's line, so the box check is the whole check.
        items.push({
          top: Math.round(markerRect.top),
          left: markerRect.left,
          label: `[${ayah.dataset.aya ?? ''}]`,
          attached
        })
      }
      items.sort((a, b) => a.top - b.top || b.left - a.left)
      const lines: string[] = []
      let lastTop = -999
      for (const item of items) {
        if (Math.abs(item.top - lastTop) > 6) {
          lastTop = item.top
          lines.push('')
        }
        lines[lines.length - 1] += `${item.label} `
      }
      void window.sabil.reportDump({ page: data.page, lines, bad: detached, total: items.length, detached })
    }, 600)
    return () => window.clearTimeout(id)
  }, [data.page])

  return (
    <div className="mushaf-sheet">
      <div className="mushaf-frame">
        <span className="mushaf-margin">{data.juzLabel}</span>
        <div className="mushaf-page" ref={box} style={{ fontSize: `${size}px` }}>
      {blocks.map((block, index) =>
        block.kind === 'sura' ? (
          <div className="mushaf-sura" key={`s-${index}`}>
            {block.name}
          </div>
        ) : (
          <span className="mushaf-ayah" key={`a-${block.item.number}`} data-ayah={block.item.number} data-aya={block.item.aya}>
            {block.head}
            {/* The rosette belongs to the last word of its own ayah, so the two
                are kept in one unbreakable box: it can never start a line
                before the word it follows. */}
            <span className="nowrap">
              {block.tail}
              <span className="mushaf-marker" data-marker={block.item.number}>
                {marker(block.item.aya)}
              </span>
            </span>{' '}
          </span>
        )
      )}
        </div>
        <div className="mushaf-foot">{data.page}</div>
      </div>
    </div>
  )
}

/**
 * Titles and sura names spell the same sura differently, so compare them with
 * the marks and the hamza forms taken out. A reciter's video is only used when
 * exactly one sura name matches it, never on a guess.
 */
function bare(text: string): string {
  return text
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
}

interface Reciter {
  id: string
  name: string
  rewaya: string
  style: string
  ayahBase: string | null
  surahBase: string | null
  suras: number
}

/**
 * The Egyptian Quran Radio generation, in the order he asked for. These are
 * matched against the names mp3quran publishes, and a name it does not carry
 * simply does not appear.
 */
const RADIO_GENERATION = [
  'محمود خليل الحصري',
  'مصطفى إسماعيل',
  'محمود علي البنا',
  'محمد رفعت',
  'محمد الطبلاوي',
  'عبدالباسط عبدالصمد',
  'محمد صديق المنشاوي'
]

export default function Mushaf({
  settings,
  onSettings,
  startPage
}: {
  settings: { favouriteReciters?: string[] } | null
  onSettings: (patch: { favouriteReciters: string[] }) => void
  startPage?: number | null
}): React.JSX.Element {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [data, setData] = useState<PageData | null>(null)
  const [page, setPage] = useState(1)
  const [mode, setMode] = useState<'page' | 'ayah'>('page')
  const [index, setIndex] = useState<'sura' | 'juz' | 'page' | null>(null)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<Match[] | null>(null)
  const [reciters, setReciters] = useState<Reciter[]>([])
  const [reciter, setReciter] = useState<string | null>(null)
  const [files, setFiles] = useState<string[]>([])
  const [audioIndex, setAudioIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [reciting, setReciting] = useState(false)
  const [reciteNote, setReciteNote] = useState<string | null>(null)
  const [downloaded, setDownloaded] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    void (async () => {
      const next = (await window.sabil.mushafMeta()) as Meta
      setMeta(next)
      const first = (await window.sabil.mushafPage(1)) as PageData
      const forced = Number((window.sabil as unknown as { startPage?: string }).startPage ?? 0)
      setPage(forced > 0 ? forced : first.lastPage || 1)
    })()
  }, [])

  // A page opened from search wins over wherever he was reading.
  useEffect(() => {
    if (startPage && startPage > 0) setPage(startPage)
  }, [startPage])

  useEffect(() => {
    void (async () => {
      const next = (await window.sabil.mushafPage(page)) as PageData
      setData(next)
      void window.sabil.mushafOpen(page)
    })()
  }, [page])

  /** The page a given ayah falls on, from the boundaries themselves. */
  const pageOf = useCallback(
    (ayahIndex: number): number => {
      if (!meta) return 1
      let found = 1
      for (const page of meta.pages) {
        if (page.start <= ayahIndex) found = page.n
        else break
      }
      return found
    },
    [meta]
  )

  const go = useCallback((target: number) => {
    setPage((current) => Math.max(1, Math.min(meta?.pageCount ?? 604, target)))
  }, [meta])

  const search = async (): Promise<void> => {
    const result = (await window.sabil.mushafSearch(query)) as { matches: Match[] }
    setMatches(result.matches)
    setIndex(null)
  }

  useEffect(() => {
    void (async () => {
      const seed = (await window.sabil.reciters()) as { reciters: Reciter[] }
      setReciters(seed.reciters ?? [])
    })()
  }, [])

  // The first reciter is ready to play, so the button is never a dead end.
  useEffect(() => {
    if (reciter || reciters.length === 0) return
    // A favourite if he has one, else المنشاوي مرتل, which has per-ayah files;
    // never the alphabetically first name, which means nothing to anybody.
    const favourite = reciters.find((entry) => (settings?.favouriteReciters ?? []).includes(entry.id))
    const minshawi = reciters.find(
      (entry) => entry.name === 'محمد صديق المنشاوي' && entry.ayahBase && entry.style.includes('مرتل')
    )
    setReciter((favourite ?? minshawi ?? reciters[0]).id)
  }, [reciter, reciters, settings?.favouriteReciters])

  /** The sura the open page starts with, which is what a recitation follows. */
  const openSura = data?.headers[0]?.sura ?? data?.ayahs[0]?.sura ?? null
  const suraInfo = meta && openSura ? meta.suras.find((sura) => sura.n === openSura) ?? null : null
  const suraName = suraInfo?.name ?? null
  const chosen = reciters.find((entry) => entry.id === reciter) ?? null
  const favourites = settings?.favouriteReciters ?? []

  /** Favourites first, then the radio generation, then rewaya, then the name. */
  const ordered = useMemo(() => {
    const rank = (entry: Reciter): [number, number, string, string] => {
      const fav = favourites.includes(entry.id) ? 0 : 1
      const radio = RADIO_GENERATION.indexOf(entry.name)
      return [fav, radio === -1 ? 99 : radio, entry.rewaya, entry.name]
    }
    return [...reciters].sort((a, b) => {
      const [fa, ra, wa, na] = rank(a)
      const [fb, rb, wb, nb] = rank(b)
      if (fa !== fb) return fa - fb
      if (ra !== rb) return ra - rb
      const byRewaya = wa.localeCompare(wb, 'ar')
      return byRewaya !== 0 ? byRewaya : na.localeCompare(nb, 'ar')
    })
  }, [reciters, favourites])

  const visible = useMemo(() => {
    const needle = bare(pickerQuery)
    if (!needle) return ordered
    return ordered.filter((entry) => bare(entry.name).includes(needle) || bare(entry.rewaya).includes(needle))
  }, [ordered, pickerQuery])

  /** Headed sections, so the ordering is visible instead of implied. */
  const groups = useMemo(() => {
    const favouritesGroup: Reciter[] = []
    const radio: Reciter[] = []
    const byRewaya = new Map<string, Reciter[]>()
    for (const entry of visible) {
      if (favourites.includes(entry.id)) favouritesGroup.push(entry)
      else if (RADIO_GENERATION.includes(entry.name)) radio.push(entry)
      else {
        const key = entry.rewaya || 'روايات أخرى'
        if (!byRewaya.has(key)) byRewaya.set(key, [])
        byRewaya.get(key)!.push(entry)
      }
    }
    const out: Array<{ title: string; items: Reciter[] }> = []
    if (favouritesGroup.length) out.push({ title: 'المفضّلون', items: favouritesGroup })
    if (radio.length) out.push({ title: 'الجيل الذهبي لإذاعة القرآن', items: radio })
    for (const [title, items] of [...byRewaya.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ar'))) {
      out.push({ title, items })
    }
    return out
  }, [visible, favourites])

  // Escape closes the sheet: this is a desktop app and he will reach for it.
  useEffect(() => {
    if (!pickerOpen) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setPickerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pickerOpen])

  const toggleFavourite = (id: string): void => {
    const next = favourites.includes(id) ? favourites.filter((entry) => entry !== id) : [...favourites, id]
    onSettings({ favouriteReciters: next })
  }

  /**
   * Who can be compared on this ayah: only the per-ayah archives, and the one
   * he is listening to comes first so the strip never opens on a stranger.
   */
  const compareReciters = reciters
    .filter((entry) => Boolean(entry.ayahBase))
    .slice()
    .sort((a, b) => {
      const rank = (id: string): number => (id === reciter ? 0 : favourites.includes(id) ? 1 : 2)
      return rank(a.id) - rank(b.id) || a.name.localeCompare(b.name, 'ar')
    })

  const startRecite = async (): Promise<void> => {
    if (!reciter || !suraInfo) return
    setReciting(true)
    setReciteNote(null)
    try {
      const plan = (await window.sabil.recitePlan(reciter, suraInfo.n, suraInfo.ayahs)) as {
        kind: 'ayah' | 'surah'
        files: string[]
        local: boolean
      }
      setFiles(plan.files)
      setAudioIndex(0)
      setDownloaded(plan.local)
      setPlaying(true)
    } catch (error) {
      setReciteNote(arabicError(error instanceof Error ? error.message : String(error)))
      setPlaying(false)
    } finally {
      setReciting(false)
    }
  }

  const stopRecite = (): void => {
    setPlaying(false)
    setFiles([])
    setAudioIndex(0)
  }

  /**
   * The same ayah in another voice.
   *
   * Only reciters with per-ayah files can be swapped mid-sura, because the ayah
   * he is on has to stay the ayah he is on. A reciter whose archive is one file
   * per sura is left out of this strip rather than faked.
   */
  const switchReciter = async (id: string): Promise<void> => {
    if (!suraInfo || id === reciter) return
    const keep = audioIndex
    const wasPlaying = playing
    setReciter(id)
    setReciteNote(null)
    try {
      const plan = (await window.sabil.recitePlan(id, suraInfo.n, suraInfo.ayahs)) as {
        kind: 'ayah' | 'surah'
        files: string[]
        local: boolean
      }
      setFiles(plan.files)
      setAudioIndex(Math.min(keep, Math.max(0, plan.files.length - 1)))
      setDownloaded(plan.local)
      setPlaying(wasPlaying)
    } catch (error) {
      setReciteNote(arabicError(error instanceof Error ? error.message : String(error)))
    }
  }

  const downloadRecite = async (): Promise<void> => {
    if (!reciter || !suraInfo) return
    setReciting(true)
    setReciteNote('بينزّل السورة…')
    try {
      const result = (await window.sabil.reciteDownload(reciter, suraInfo.n, suraInfo.ayahs)) as {
        files: number
        kind: 'ayah' | 'surah'
      }
      setDownloaded(true)
      setReciteNote(
        result.kind === 'ayah'
          ? `اتنزّلت السورة (${count(result.files)} آية). هتشتغل من غير إنترنت.`
          : 'اتنزّلت السورة. هتشتغل من غير إنترنت.'
      )
    } catch (error) {
      setReciteNote(arabicError(error instanceof Error ? error.message : String(error)))
    } finally {
      setReciting(false)
    }
  }

  // Drive the audio element from state, and roll on to the next ayah by itself.
  useEffect(() => {
    const element = audioRef.current
    if (!element) return
    if (!playing || files.length === 0) {
      element.pause()
      return
    }
    if (element.getAttribute('src') !== files[audioIndex]) element.setAttribute('src', files[audioIndex])
    void element.play().catch((error: unknown) => {
      setReciteNote(arabicError(error instanceof Error ? error.message : String(error)))
      setPlaying(false)
    })
  }, [playing, files, audioIndex])

  if (!meta || !data) {
    return (
      <section className="page">
        <p className="muted">بيتجهّز…</p>
      </section>
    )
  }

  return (
    <section className="page mushaf">
      <div className="recite-bar">
        <span className="recite-label">تلاوة</span>
        <button type="button" className="reciter-current" onClick={() => setPickerOpen(true)}>
          <span>{chosen ? chosen.name : 'اختار قارئ'}</span>
          {chosen ? <span className="muted small">{[chosen.rewaya, chosen.style].filter(Boolean).join(' · ')}</span> : null}
          <span className="muted small">{chosen && !chosen.ayahBase ? 'سورة كاملة' : chosen ? 'آية آية' : ''}</span>
        </button>
        {files.length > 0 && compareReciters.length > 1 ? (
          <div className="recite-compare" role="group" aria-label="نفس الآية بصوت قارئ تاني">
            {compareReciters.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`compare-chip${entry.id === reciter ? ' active' : ''}`}
                title={`${entry.name} — ${entry.rewaya}`}
                onClick={() => void switchReciter(entry.id)}
              >
                {entry.name}
              </button>
            ))}
          </div>
        ) : null}
        <button
          type="button"
          className="primary small"
          disabled={!reciter || reciting || !suraInfo}
          onClick={() => (playing ? stopRecite() : void startRecite())}
        >
          {playing ? 'وقف' : reciting ? 'بيجهّز…' : suraName ? `اسمع سورة ${suraName}` : 'اسمع السورة'}
        </button>
        <button type="button" className="ghost-button small" disabled={!reciter || reciting || downloaded} onClick={() => void downloadRecite()}>
          {downloaded ? 'محمّلة' : 'نزّلها'}
        </button>
        <audio
          ref={audioRef}
          onEnded={() => {
            if (audioIndex + 1 < files.length) setAudioIndex(audioIndex + 1)
            else setPlaying(false)
          }}
          onError={() => {
            setReciteNote('التلاوة مش راضية تشتغل. جرّب تاني أو نزّلها الأول.')
            setPlaying(false)
          }}
        />
        <span className="muted small recite-note">
          {reciteNote ??
            (chosen
              ? `${[chosen.rewaya, chosen.style].filter(Boolean).join(' · ')}${
                  chosen.ayahBase ? '' : ' — السورة كاملة، من غير تقسيم آيات'
                } · من mp3quran.net`
              : '')}
          {playing && files.length > 1 ? ` · الآية ${count(audioIndex + 1)} من ${count(files.length)}` : ''}
        </span>
      </div>

      {pickerOpen ? (
        <div className="sheet-backdrop" onClick={() => setPickerOpen(false)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-title-row">
              <h2 className="card-title">القرّاء</h2>
              <span className="muted small">
                {countWords(reciters.length, true)} نسخة تلاوة، منها{' '}
                {countWords(reciters.filter((entry) => entry.ayahBase).length, true)} آية بآية
              </span>
              <button type="button" className="ghost-button small sheet-close" onClick={() => setPickerOpen(false)}>
                × إغلاق
              </button>
            </div>
            <div className="sheet-head">
              <input
                className="sheet-search"
                value={pickerQuery}
                autoFocus
                placeholder="دوّر باسم القارئ أو الرواية"
                onChange={(event) => setPickerQuery(event.target.value)}
              />
            </div>
            <div className="reciter-scroll">
              {groups.map((group) => (
                <section key={group.title} className="reciter-group">
                  <h3 className="reciter-group-head">
                    <span>{group.title}</span>
                    <span className="muted small">{count(group.items.length)}</span>
                  </h3>
                  <ul className="reciter-list">
                    {group.items.map((entry) => (
                      <li key={entry.id} className={entry.id === reciter ? 'active' : ''}>
                        <button type="button" className="star" onClick={() => toggleFavourite(entry.id)} aria-label="مفضّل">
                          {favourites.includes(entry.id) ? '★' : '☆'}
                        </button>
                        <button
                          type="button"
                          className="reciter-pick"
                          onClick={() => {
                            setReciter(entry.id)
                            stopRecite()
                            setReciteNote(null)
                            setPickerOpen(false)
                          }}
                        >
                          <span className="reciter-name">{entry.name}</span>
                          <span className="muted small">{[entry.rewaya, entry.style].filter(Boolean).join(' · ')}</span>
                        </button>
                        <span className={`badge ${entry.ayahBase ? 'ok' : 'soft'}`}>
                          {entry.ayahBase ? 'آية آية' : 'سورة كاملة'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              {groups.length === 0 ? <p className="muted small">مفيش قارئ بالاسم ده.</p> : null}
            </div>
          </div>
        </div>
      ) : null}

      <header className="page-head">
        <div>
          <h1 className="display">المصحف</h1>
          <p className="muted">صفحة {toArabicDigits(page)} من {toArabicDigits(meta.pageCount)} · الصفحات على ترتيب مصحف المدينة، وتقسيم السطور جوه الصفحة من عندنا</p>
        </div>
        <div className="row">
          <div className="chips">
            <button type="button" className={`chip${mode === 'page' ? ' active' : ''}`} onClick={() => setMode('page')}>
              صفحة
            </button>
            <button type="button" className={`chip${mode === 'ayah' ? ' active' : ''}`} onClick={() => setMode('ayah')}>
              آية آية
            </button>
          </div>
        </div>
      </header>

      <div className="mushaf-bar">
        <div className="row">
          <button type="button" className="ghost-button small" onClick={() => setIndex(index === 'sura' ? null : 'sura')}>
            السور
          </button>
          <button type="button" className="ghost-button small" onClick={() => setIndex(index === 'juz' ? null : 'juz')}>
            الأجزاء
          </button>
          <button type="button" className="ghost-button small" onClick={() => setIndex(index === 'page' ? null : 'page')}>
            الصفحات
          </button>
        </div>
        <div className="row mushaf-search">
          <input
            className="input"
            value={query}
            placeholder="دوّر في القرآن"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void search()
            }}
          />
          <button type="button" className="ghost-button small" onClick={() => void search()}>
            دوّر
          </button>
        </div>
        <div className="row">
          <button
            type="button"
            className={`ghost-button small${data.bookmarks.includes(page) ? ' active' : ''}`}
            onClick={() => void window.sabil.mushafBookmark(page).then(() => window.sabil.mushafPage(page)).then((next) => setData(next as PageData))}
          >
            {data.bookmarks.includes(page) ? 'معلّم' : 'علّم الصفحة'}
          </button>
        </div>
      </div>

      {index === 'sura' ? (
        <div className="mushaf-index">
          {meta.suras.map((sura) => {
            const pageOfSura = pageOf(sura.start)
            return (
              <button
                key={sura.n}
                type="button"
                className="index-item"
                onClick={() => {
                  go(pageOfSura)
                  setIndex(null)
                }}
                title={`${sura.ayahs} آية`}
              >
                <span>{sura.n}. {sura.name}</span>
                <span className="muted small">ص {pageOfSura}</span>
              </button>
            )
          })}
        </div>
      ) : null}

      {index === 'juz' ? (
        <div className="mushaf-index">
          {meta.juzs.map((juz) => (
            <button
              key={juz.n}
              type="button"
              className="index-item"
              onClick={() => {
                go(pageOf(juz.start))
                setIndex(null)
              }}
            >
              <span>الجزء {juz.n}</span>
            </button>
          ))}
        </div>
      ) : null}

      {index === 'page' ? (
        <div className="mushaf-index pages">
          {Array.from({ length: meta.pageCount }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              className={`index-page${n === page ? ' active' : ''}`}
              onClick={() => {
                go(n)
                setIndex(null)
              }}
            >
              {n}
            </button>
          ))}
        </div>
      ) : null}

      {matches ? (
        <div className="mushaf-results">
          <div className="row">
            <span className="muted small">{matches.length} نتيجة</span>
            <button type="button" className="link" onClick={() => setMatches(null)}>
              اقفل البحث
            </button>
          </div>
          {matches.map((match) => (
            <button
              key={match.number}
              type="button"
              className="result-item"
              onClick={() => {
                go(match.page)
                setMatches(null)
              }}
            >
              <span>{match.text}</span>
              <span className="muted small">صفحة {toArabicDigits(match.page)}</span>
            </button>
          ))}
        </div>
      ) : null}

      {mode === 'page' ? (
        <PageView data={data} />
      ) : (
        <div className="mushaf-ayat">
          {data.ayahs.map((item) => (
            <div className="ayah-row" key={item.number}>
              <span className="ayah-text">{item.text}</span>
              <span className="muted small ayah-ref">
                {meta.suras[item.sura - 1]?.name} · {item.aya}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="mushaf-nav">
        <button type="button" className="ghost-button" onClick={() => go(page - 1)} disabled={page <= 1}>
          الصفحة اللي قبل
        </button>
        <span className="muted small">{toArabicDigits(page)} / {toArabicDigits(meta.pageCount)}</span>
        <button type="button" className="ghost-button" onClick={() => go(page + 1)} disabled={page >= meta.pageCount}>
          الصفحة اللي بعد
        </button>
      </div>
    </section>
  )
}
