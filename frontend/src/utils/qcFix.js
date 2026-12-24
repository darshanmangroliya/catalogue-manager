// Failed QC: what the seller typed for each refused saree, and whether it can go into the corrected file.

export const emptyAnswer = () => ({ values: {}, confirmed: false, skip: false })

const same = (a, b) => String(a ?? '').trim() === String(b ?? '').trim()

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The refused words still in a text. Whole words only: "carefully" doesn't hold "care". */
export const wordsLeft = (text, words = []) =>
  words.filter((w) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(w)}(?![\\p{L}\\p{N}])`, 'iu').test(String(text ?? '')))

/** What still stops one saree: a list of headers to answer, or ['confirm']. Empty when it can be sent. */
export function openItems(saree, answer = emptyAnswer()) {
  if (saree.kind === 'duplicate') return ['duplicate']
  const open = saree.asks.filter((a) => {
    const v = String(answer.values[a.header] ?? a.value ?? '')
    if (a.mustChange && same(v, a.value) && !(a.mayKeep && answer.confirmed)) return true
    return !(a.mayKeepWord && answer.confirmed) && wordsLeft(v, a.avoid).length > 0
  }).map((a) => a.header)
  const edited = Object.entries(answer.values).some(([h, v]) => !same(v, saree.details?.[h]))
  if (saree.confirm && !answer.confirmed && !edited) open.push('confirm')
  return open
}

/** Sorts the refused sarees by what happens to them when Fix is pressed. */
export function splitSarees(sarees, answers = {}) {
  const out = { send: [], waiting: [], skipped: [], duplicates: [] }
  for (const s of sarees) {
    const a = answers[s.row] || emptyAnswer()
    if (s.kind === 'duplicate') out.duplicates.push(s)
    else if (a.skip) out.skipped.push(s)
    else if (openItems(s, a).length) out.waiting.push(s)
    else out.send.push(s)
  }
  return out
}

/** The message for a file that has nothing to fix: { title, text }. Null when at least one saree can be corrected. */
export function nothingToFix({ sarees, counts }) {
  if (!sarees.length) {
    return counts.waiting
      ? { title: 'Nothing to fix yet', text: 'No saree in this file is refused so far. Some are still waiting for a result, so download the file again after QC.' }
      : { title: 'Nothing to fix', text: 'No saree in this file was refused.' }
  }
  if (sarees.some((s) => s.kind !== 'duplicate')) return null
  const one = sarees.length === 1
  return {
    title: `Nothing to fix: ${one ? 'the refused saree is' : `all ${sarees.length} refused sarees are`} already listed on this account`,
    text: `There is no Fix button, because changing the description, photo or SKU doesn't get ${one ? 'this saree' : 'these sarees'} accepted a second time. Put your new details on the live ${one ? 'listing' : 'listings'} instead, as shown below.`,
  }
}

export const toPlan = (sarees, answers = {}) =>
  sarees.map((s) => ({ row: s.row, values: answers[s.row]?.values || {}, confirmed: Boolean(answers[s.row]?.confirmed) }))

/** The file the server sent back as text (base64) → something the browser can save. */
export function toBlob(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  return new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

/** Only the part of a long text that changes, with a few words around it: { from, to }. */
export function changedPart(from = '', to = '', around = 30) {
  if (from.length < 120 && to.length < 120) return { from, to }
  const most = Math.min(from.length, to.length)
  let start = 0
  while (start < most && from[start] === to[start]) start += 1
  let end = 0
  while (end < most - start && from[from.length - 1 - end] === to[to.length - 1 - end]) end += 1
  const cut = (t) => {
    const a = Math.max(0, start - around)
    const b = Math.min(t.length, t.length - end + around)
    return `${a > 0 ? '…' : ''}${t.slice(a, b)}${b < t.length ? '…' : ''}`
  }
  return { from: cut(from), to: cut(to) }
}
