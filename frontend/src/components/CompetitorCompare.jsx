import { useRef, useState } from 'react'
import { UploadCloud, Users, X } from 'lucide-react'
import { readFlipkartHtml } from '../utils/liveListingAudit.js'
import { isMeeshoHtml, readMeeshoHtml } from '../utils/meeshoLiveAudit.js'

export const MAX_COMPETITORS = 3

export function Section({ n, title, children }) {
  return (
    <section className="mt-5">
      <h4 className="text-sm font-semibold text-slate-900">{n}. {title}</h4>
      <div className="mt-1.5 text-sm text-slate-700">{children}</div>
    </section>
  )
}

/** Reads a saved Flipkart or Meesho product page file, or throws an error that says what to do. */
export async function readPage(f, market = 'Flipkart') {
  const html = await f.text()
  if (!/<html|<body|<h1/i.test(html)) throw new Error(`${f.name} is not a saved web page. Save the product page as “Webpage, HTML only” and pick that file.`)
  const meesho = market === 'Meesho'
  if (meesho && !isMeeshoHtml(html) && /flipkart/i.test(html.slice(0, 200000))) throw new Error(`${f.name} is a Flipkart page. Pick a page saved from meesho.com here.`)
  const read = meesho ? readMeeshoHtml(html) : readFlipkartHtml(html)
  if (!read.title && !Object.keys(read.specs).length && read.price === null) throw new Error(`No ${market} product could be read from ${f.name}. Open the product page itself on ${meesho ? 'meesho.com' : 'flipkart.com'} (not search results) and save it again.`)
  return read
}

/**
 * Picks 2 or 3 saved competitor product pages (Step 2 of the Flipkart Listing Audit guide).
 *   rivals: [{ file, page }], onChange(next rivals), hint: how to save the pages.
 */
export function CompetitorPicker({ rivals, onChange, market = 'Flipkart', hint = 'Save each product page the same way and pick the files here.' }) {
  const [rivalError, setRivalError] = useState('')
  const rivalInput = useRef(null)
  const setRivals = (fn) => onChange(fn(rivals))

  async function pickRivals(files) {
    setRivalError('')
    const room = MAX_COMPETITORS - rivals.length
    const list = [...files]
    if (list.length > room) setRivalError(`Two or three competitors are enough: only the first ${room} file${room === 1 ? ' was' : 's were'} added.`)
    const added = []
    for (const f of list.slice(0, Math.max(0, room))) {
      try {
        added.push({ file: f.name, page: await readPage(f, market) })
      } catch (e) {
        setRivalError(e.message || `${f.name} could not be read.`)
      }
    }
    if (added.length) onChange([...rivals, ...added].slice(0, MAX_COMPETITORS))
  }

  return (
    <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Users className="h-4 w-4" /> Compare with competitors <span className="font-normal text-slate-500">(optional, 2 or 3)</span></p>
      <p className="mt-1 text-sm text-slate-600">Search your main keyword on {market} and pick 2 or 3 similar sarees on {market === 'Meesho' ? 'the first screens' : 'page 1 or 2'}, with good ratings and a price close to yours. {hint}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input ref={rivalInput} type="file" multiple accept=".html,.htm,text/html" className="hidden" aria-label="Saved competitor product pages" onChange={(e) => { pickRivals(e.target.files || []); e.target.value = '' }} />
        {rivals.length < MAX_COMPETITORS && <button type="button" className="btn-secondary" onClick={() => rivalInput.current?.click()}><UploadCloud className="h-4 w-4" /> Pick competitor pages</button>}
        {rivals.map((r, k) => (
          <span key={`${r.file}-${k}`} className="inline-flex items-center gap-1 rounded bg-white px-2 py-1 text-sm text-slate-700 ring-1 ring-slate-200">
            {r.file}
            <button type="button" className="text-slate-400 hover:text-red-600" aria-label={`Remove ${r.file}`} onClick={() => setRivals((x) => x.filter((_, j) => j !== k))}><X className="h-3.5 w-3.5" /></button>
          </span>
        ))}
      </div>
      {rivalError && <p className="mt-2 rounded bg-red-50 px-2 py-1 text-sm text-red-800">{rivalError}</p>}
    </div>
  )
}

/** The competitor analysis from compareCompetitors: table, strengths and weaknesses, gaps. */
export function CompetitorReport({ cmp }) {
  return (
    <div className="mt-6 border-t border-slate-200 pt-4">
      <h4 className="text-base font-semibold text-slate-900">Competitor analysis</h4>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-slate-500">
            <th className="py-1 pr-3 font-medium" />
            {cmp.names.map((n, k) => <th key={k} className={`py-1 pr-3 font-semibold ${k === 0 ? 'text-indigo-700' : 'text-slate-800'}`}>{n}</th>)}
          </tr></thead>
          <tbody>
            {cmp.table.map((row) => (
              <tr key={row.label} className="border-t border-slate-100">
                <td className="py-1 pr-3 text-slate-500">{row.label}</td>
                {row.values.map((v, k) => <td key={k} className={`py-1 pr-3 ${v === null ? 'italic text-slate-400' : k === 0 ? 'font-medium text-indigo-800' : 'text-slate-800'}`}>{v ?? 'Not found'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Section n="A" title="Their strengths and weaknesses">
        <ul className="space-y-1.5">
          {cmp.competitors.map((c, k) => (
            <li key={k}>
              <span className="font-medium">{c.name}</span> <span className="text-slate-500">({c.title || 'title not found'})</span>
              <br /><span className="text-emerald-700">Strengths:</span> {c.strengths.join(', ') || 'none found'}
              <br /><span className="text-red-700">Weaknesses:</span> {c.weaknesses.join(', ') || 'none found'}
            </li>
          ))}
        </ul>
      </Section>
      <Section n="B" title="Keywords and details they use that you don't">
        {cmp.missingKeywords.length ? <ul className="flex flex-wrap gap-1.5">{cmp.missingKeywords.map((k) => <li key={k} className="rounded bg-slate-100 px-2 py-0.5">{k}</li>)}</ul> : <p>No keywords from their {cmp.market === 'Meesho' ? 'product names' : 'titles or highlights'} are missing from yours.</p>}
        {cmp.missingSpecs.length > 0 && <p className="mt-2">Details they fill and you don't: {cmp.missingSpecs.join(', ')}.</p>}
        {cmp.missingHighlights.length > 0 && (
          <>
            <p className="mt-2">Their highlights:</p>
            <ul className="list-disc pl-5">{cmp.missingHighlights.map((h) => <li key={h}>{h}</li>)}</ul>
          </>
        )}
      </Section>
      <Section n="C" title="What their buyers complain about">
        {cmp.painPoints.length ? (
          <ul className="list-disc space-y-1 pl-5">
            {cmp.painPoints.map((p) => <li key={p.name}><span className="font-medium">{p.name}</span>{p.quotes.length ? <span className="text-slate-500">: “{p.quotes[0]}”</span> : ''}</li>)}
          </ul>
        ) : <p>No complaints found in the reviews on their pages. {cmp.market === 'Meesho' ? 'Meesho' : 'Flipkart'} only shows a few reviews on the product page.</p>}
      </Section>
      <Section n="D" title="Price">
        {cmp.pricing.length ? <ul className="list-disc pl-5">{cmp.pricing.map((p) => <li key={p}>{p}</li>)}</ul> : <p>Prices could not be compared.</p>}
      </Section>
      <Section n="E" title="Fill the gaps">
        <ol className="list-decimal space-y-1 pl-5">{cmp.gaps.map((g) => <li key={g}>{g}</li>)}</ol>
      </Section>
    </div>
  )
}
