// Only for new memorization records. Word identities must already be validated against the selected range.
export function scoreMushafV2(lines, marks) {
  if (!Number.isInteger(lines) || lines < 1 || lines > 9060) throw new RangeError('lines')
  const words = new Map(), pages = new Map()
  for (const {surah, ayah, word, page, kind, position} of marks) {
    if (![surah, ayah, word, page, position].every(Number.isSafeInteger) ||
        surah < 1 || surah > 114 || ayah < 1 || word < 1 || page < 1 || page > 604 ||
        !['WORD','LETTER','HARAKAH','ADDITION','PROMPT'].includes(kind) ||
        position < 0 || (['LETTER','HARAKAH'].includes(kind) !== (position > 0))) {
      throw new RangeError('mark')
    }
    const key = [surah, ayah, word].join(':')
    const entry = words.get(key) ?? {page, previous:[surah, ayah, word-1].join(':'), details:new Set(), quarters:0}
    if (page !== entry.page) throw new RangeError('inconsistent page')
    if (kind === 'WORD') entry.full = true
    else if (kind === 'PROMPT') entry.prompt = true
    else if (!entry.details.has(kind + position)) {
      entry.details.add(kind + position)
      entry.quarters = Math.min(4, entry.quarters + (kind === 'ADDITION' ? 2 : 1))
    }
    words.set(key, entry)
  }
  let quarters = 0, prompts = 0, overLimit = false
  for (const mark of words.values()) {
    const page = pages.get(mark.page) ?? {q:0, p:0}
    const previous = words.get(mark.previous)
    const continued = mark.full && previous?.full
    const q = mark.full ? 4 : mark.quarters
    if (!continued) quarters += q
    if (!continued || previous.page !== mark.page) page.q += q
    if (!q && mark.prompt) { prompts++; page.p++ }
    pages.set(mark.page, page)
    overLimit ||= page.q > 4 || page.p > 2
  }
  const allowance = Math.ceil(lines / 15)
  overLimit ||= quarters > allowance * 4 || prompts > allowance * 2
  const units = quarters + prompts * 2
  const raw = 100 - 75 * units / lines
  const safety = Math.round(Math.max(0, Math.min(raw, overLimit ? 69.9 : 100)) * 10 + 1e-9) / 10
  const points = Math.round(Math.max(0, lines/15 - units/16) * 100 + 1e-9) / 100
  return {quarters, prompts, overLimit, safety, points}
}
