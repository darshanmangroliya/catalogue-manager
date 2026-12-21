import { useMemo, useRef, useState } from 'react'
import { ClipboardCopy, FileSearch, UploadCloud } from 'lucide-react'
import Modal from './ui/Modal.jsx'
import MarketplaceTag from './ui/MarketplaceTag.jsx'
import { auditLiveListing, auditText, readFlipkartHtml } from '../utils/liveListingAudit.js'

const CHIP = {
  Critical: 'bg-red-600 text-white',
  High: 'bg-orange-500 text-white',
  Medium: 'bg-amber-200 text-amber-900',
  Low: 'bg-slate-200 text-slate-700',
}
const SCORE = (s) => (s >= 85 ? 'bg-emerald-100 text-emerald-800 ring-emerald-200' : s >= 60 ? 'bg-amber-100 text-amber-800 ring-amber-200' : 'bg-red-100 text-red-800 ring-red-200')
const money = (n) => (n === null || n === undefined ? null : `₹${Number(n).toLocaleString('en-IN')}`)

function Section({ n, title, children }) {
  return (
    <section className="mt-5">
      <h4 className="text-sm font-bold text-slate-900">{n}. {title}</h4>
      <div className="mt-1.5 text-sm text-slate-700">{children}</div>
    </section>
  )
}

/**
 * Listing Audit of a live Flipkart listing (Step 1 of the Flipkart Listing Audit guide). The seller saves the product
 * page from flipkart.com as "Webpage, HTML only" and picks the file here; the page is read in the browser and
 * checked on title keywords, specifications, highlights, description, photos, price, ratings and delivery.
 *   template: the Flipkart template, so the details it takes are the ones counted (optional).
 */
export default function LiveListingAudit({ open, onClose, template, onCopied }) {
  const [file, setFile] = useState(null)
  const [page, setPage] = useState(null)
  const [error, setError] = useState('')
  const input = useRef(null)
  const audit = useMemo(() => (page ? auditLiveListing(page, { template }) : null), [page, template])

  async function pick(f) {
    if (!f) return
    setError('')
    setPage(null)
    setFile(f.name)
    try {
      const html = await f.text()
      if (!/<html|<body|<h1/i.test(html)) throw new Error('This is not a saved web page. Save the product page as “Webpage, HTML only” and pick that file.')
      const read = readFlipkartHtml(html)
      if (!read.title && !Object.keys(read.specs).length && read.price === null) throw new Error('No Flipkart product could be read from this page. Open the product page itself on flipkart.com (not search results) and save it again.')
      setPage(read)
    } catch (e) {
      setError(e.message || 'The file could not be read.')
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(auditText(page, audit))
      onCopied?.('Audit copied. Paste it into your notes or a chat.')
    } catch {
      onCopied?.('Copy is blocked in this browser. Select the report and copy it by hand.')
    }
  }

  const facts = page ? [
    ['Title', page.title],
    ['Price', money(page.price)],
    ['MRP', money(page.mrp)],
    ['Discount', page.discount !== null && page.discount !== undefined ? `${page.discount}% off` : null],
    ['Rating', page.rating !== null ? `${page.rating} ★` : null],
    ['Ratings and reviews', page.ratings !== null ? `${page.ratings.toLocaleString('en-IN')} ratings, ${(page.reviews ?? 0).toLocaleString('en-IN')} reviews` : null],
    ['Photos', page.images || null],
    ['Specifications', Object.keys(page.specs).length || null],
    ['Highlights', page.highlights.length || null],
    ['Description', page.description ? `${page.description.length} characters` : null],
    ['Seller', page.seller ? `${page.seller}${page.sellerRating !== null ? ` (${page.sellerRating} ★)` : ''}` : null],
    ['Delivery', page.unavailable ? 'Sold out / unavailable' : page.delivery ? `By ${page.delivery}` : null],
  ] : []

  return (
    <Modal open={open} onClose={onClose} size="xl" title="Flipkart Listing Audit"
      subtitle="Find why a live listing sells little or ranks low: title keywords, specifications, highlights, description, photos, price, ratings and delivery."
      footer={<>
        {audit && <button type="button" className="btn-secondary" onClick={copy}><ClipboardCopy className="h-4 w-4" /> Copy report</button>}
        <button type="button" className="btn-primary" onClick={onClose}>Close</button>
      </>}>
      <ol className="list-decimal space-y-0.5 pl-5 text-sm text-slate-600">
        <li>Open the product page of a low or medium-selling saree on flipkart.com. Start with one that sells now and then, not your best-seller.</li>
        <li>Right-click the page, choose <b>Save as…</b>, set the format to <b>Webpage, HTML only</b> and save.</li>
        <li>Pick the saved file below. It is read on this computer and not uploaded anywhere.</li>
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <input ref={input} type="file" accept=".html,.htm,text/html" className="hidden" aria-label="Saved Flipkart product page" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
        <button type="button" className="btn-secondary" onClick={() => input.current?.click()}><UploadCloud className="h-4 w-4" /> {page ? 'Pick another page' : 'Pick the saved page'}</button>
        {file && <span className="text-sm text-slate-500">{file}</span>}
      </div>
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {audit && (
        <div className="mt-4 border-t border-slate-200 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <MarketplaceTag marketplace="Flipkart" />
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${SCORE(audit.score)}`}>{audit.score}/100 · {audit.grade}</span>
            <span className="text-xs font-medium text-slate-500">{audit.specs.filled} of {audit.specs.total} details filled</span>
          </div>

          <details className="mt-3 rounded-md border border-slate-200 px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium text-slate-700"><FileSearch className="mr-1 inline h-4 w-4" />What the app read from the page</summary>
            <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
              {facts.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className={v === null || v === undefined || v === '' ? 'text-slate-400 italic' : 'text-slate-800'}>{v === null || v === undefined || v === '' ? 'Not found' : v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-xs text-slate-500">Flipkart changes its pages often. If something shows “Not found” but is on the page, the check about it may be wrong: send the saved file so the reading can be fixed.</p>
          </details>

          <Section n={1} title="Executive summary"><p>{audit.summary}</p></Section>
          <Section n={2} title="Root causes of low sales and ranking">
            {audit.rootCauses.length ? <ul className="list-disc space-y-1 pl-5">{audit.rootCauses.map((r) => <li key={r}>{r}</li>)}</ul> : <p>No critical or high problems found.</p>}
          </Section>
          <Section n={3} title="Issues by severity">
            {audit.issues.length ? (
              <ul className="space-y-1">
                {audit.issues.map((i, k) => (
                  <li key={k} className="flex gap-2">
                    <span className={`mt-0.5 h-fit shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${CHIP[i.severity]}`}>{i.severity}</span>
                    <span><span className="font-medium">{i.area}:</span> {i.message}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-emerald-700">Nothing the audit looks for is missing.</p>}
          </Section>
          <Section n={4} title="Title and keyword gaps">
            {audit.missingKeywords.length ? (
              <>
                <p>Search phrases buyers use for this saree that aren't in the title, highlights or description:</p>
                <ul className="mt-1 flex flex-wrap gap-1.5">{audit.missingKeywords.map((k) => <li key={k} className="rounded bg-slate-100 px-2 py-0.5">{k}</li>)}</ul>
              </>
            ) : <p>No missing search phrases found from the saree's details.</p>}
          </Section>
          <Section n={5} title="Category, attribute and specification gaps">
            <p>{audit.specs.filled} of {audit.specs.total} details are filled{audit.specs.empty.length ? '. Empty:' : '.'}</p>
            {audit.specs.empty.length > 0 && <ul className="mt-1 flex flex-wrap gap-1.5">{audit.specs.empty.map((h) => <li key={h} className="rounded bg-amber-50 px-2 py-0.5 text-amber-900">{h}</li>)}</ul>}
          </Section>
          <Section n={6} title="Image and content issues">
            {(() => {
              const list = audit.issues.filter((i) => /Photos|Highlights/.test(i.area))
              return list.length ? <ul className="list-disc space-y-1 pl-5">{list.map((i, k) => <li key={k}>{i.message}</li>)}</ul> : <p>No photo or content problems found.</p>
            })()}
          </Section>
          <Section n={7} title="What to fix, most important first">
            {audit.actions.length ? <ol className="list-decimal space-y-1 pl-5">{audit.actions.map((a) => <li key={a}>{a}</li>)}</ol> : <p>Nothing to fix.</p>}
          </Section>
          <p className="mt-4 text-xs text-slate-500">Take a screenshot of the saree's search rank now and again one week after the changes to see the effect. Ratings, delivery and search rank can't be checked before upload, so this audit is for live listings; New Catalogue's listing check covers new sarees.</p>
        </div>
      )}
    </Modal>
  )
}
