import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import Modal from '../components/ui/Modal.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { apiError } from '../api/client.js'
import { formatDate } from '../utils/format.js'
import { flipkartApi } from './api.js'
import { FIELD_NAMES, FIELDS, OldAndNew, ResultBadge, showValue } from './changeParts.jsx'

const TITLES = { edit: 'Change price and stock', review: 'Review before sending', result: 'Result' }

// What is wrong with a typed value, or null. The server checks again, with the values Flipkart has at that moment.
function mistake(field, row, typed) {
  const value = typed[field]
  if (!value) return null
  if (!/^\d+$/.test(value)) return 'Use a whole number'
  if (field !== 'stock' && Number(value) < 1) return 'Must be 1 or more'
  if (field === 'stock') return null
  const mrp = Number(typed.mrp || row.mrp)
  const price = Number(typed.sellingPrice || row.sellingPrice)
  if (mrp && price > mrp && (field === 'sellingPrice' || !typed.sellingPrice)) return field === 'mrp' ? 'Lower than the selling price' : 'Higher than the MRP'
  return null
}

/** Type new values, review them, send them, see the results. All rows belong to the one account. */
export default function ChangeDialog({ account, rows, onClose, onDone }) {
  const [step, setStep] = useState('edit')
  const [typed, setTyped] = useState({}) // sku -> { mrp, sellingPrice, stock } as text
  const [items, setItems] = useState([]) // the server's review
  const [batch, setBatch] = useState(null) // the server's id for one press of Send
  const [confirmed, setConfirmed] = useState(false)
  const [results, setResults] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const wanted = rows
    .map(({ sku }) => ({ sku, ...Object.fromEntries(FIELDS.filter(([f]) => typed[sku]?.[f]).map(([f]) => [f, Number(typed[sku][f])])) }))
    .filter((i) => Object.keys(i).length > 1)
  const wrong = rows.some((row) => FIELDS.some(([f]) => mistake(f, row, typed[row.sku] || {})))
  const sending = items.filter((i) => !i.problem && i.changes.length)

  const run = async (work) => {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (err) {
      setError(apiError(err).message)
    } finally {
      setBusy(false)
    }
  }
  const review = () => run(async () => {
    const r = await flipkartApi.reviewChanges(account.accountId, wanted)
    setItems(r.items)
    setBatch(r.batch)
    setConfirmed(false)
    setStep('review')
  })
  const send = () => run(async () => {
    setResults(await flipkartApi.sendChanges(account.accountId, {
      batch,
      items: sending.map((i) => ({ sku: i.sku, ...Object.fromEntries(i.changes.map((c) => [c.field, c.to])), reviewed: i.now })),
    }))
    setStep('result')
  })
  const close = step === 'result' ? onDone : onClose
  const oldValue = (sku, field) => sending.find((i) => i.sku === sku)?.changes.find((c) => c.field === field)?.from
  const updated = results.filter((r) => r.result === 'updated').length

  const waiting = busy && <Spinner className="h-4 w-4 text-white" />
  const footer = {
    edit: (
      <>
        <button className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn-primary" onClick={review} disabled={busy || wrong || !wanted.length}>{waiting} Review changes</button>
      </>
    ),
    review: (
      <>
        <button className="btn-secondary" onClick={() => { setError(null); setStep('edit') }} disabled={busy}>Back</button>
        <button className="btn-primary" onClick={send} disabled={busy || !confirmed || !sending.length}>{waiting} Send {sending.length} to Flipkart</button>
      </>
    ),
    result: <button className="btn-primary" onClick={onDone}>Done</button>,
  }[step]

  return (
    <Modal open size="xl" title={TITLES[step]} subtitle={<>Flipkart store: <b className="text-indigo-700">{account.label}</b></>} onClose={busy ? undefined : close} footer={footer}>
      {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm break-words text-red-700" role="alert">{error}</p>}

      {step === 'edit' && (
        <>
          {account.priceRefusedAt && (
            <div className="mb-4 flex gap-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800" role="note">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                <b>Flipkart will probably refuse new prices for this store.</b> It did on {formatDate(account.priceRefusedAt)}, because it works out the selling price from your expected
                settlement price (bank settlement). Change that in Seller Hub. This is only about prices.
              </p>
            </div>
          )}
          <p className="mb-3 text-sm text-slate-600">Type only what you want to change. An empty box keeps the current value.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="bg-slate-50">
                <tr><th className="th">Seller SKU</th>{FIELDS.map(([f, name]) => <th key={f} className="th">{name}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.sku} className="border-t border-slate-100 align-top">
                    <td className="td font-medium break-all text-slate-900">{row.sku}</td>
                    {FIELDS.map(([f, name]) => {
                      const problem = mistake(f, row, typed[row.sku] || {})
                      return (
                        <td key={f} className="td">
                          <p className="mb-1 text-xs text-slate-500">Now {showValue(f, row[f])}</p>
                          <input
                            className={`input w-32 ${problem ? 'input-error' : ''}`}
                            aria-label={`New ${name} for ${row.sku}`}
                            aria-invalid={Boolean(problem)}
                            inputMode="numeric"
                            autoComplete="off"
                            placeholder={f === 'stock' ? 'New stock' : 'New price'}
                            value={typed[row.sku]?.[f] || ''}
                            onChange={(e) => setTyped((old) => ({ ...old, [row.sku]: { ...old[row.sku], [f]: e.target.value.trim() } }))}
                          />
                          {problem && <p className="mt-1 text-xs text-red-600">{problem}</p>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {step === 'review' && (
        <>
          {/* No sideways scrolling here: the new values must be in view before the user can send them. */}
          <div>
            <table className="w-full">
              <thead className="bg-slate-50">
                <tr><th className="th">Seller SKU</th><th className="th">What changes</th></tr>
              </thead>
              <tbody>
                {items.flatMap((i) => (i.problem || !i.changes.length
                  ? [
                    <tr key={i.sku} className="border-t border-slate-100">
                      <td className="td font-medium break-all text-slate-900">{i.sku}</td>
                      <td className={`td ${i.problem ? 'text-red-700' : 'text-slate-500'}`}>{i.problem ? `Will not be sent. ${i.problem}` : 'Nothing to change. Flipkart already has these values.'}</td>
                    </tr>,
                  ]
                  : i.changes.map((c) => (
                    <tr key={`${i.sku} ${c.field}`} className="border-t border-slate-100">
                      <td className="td font-medium break-all text-slate-900">{i.sku}</td>
                      <td className="td">
                        <span className="mr-2 inline-block text-slate-500">{FIELD_NAMES[c.field]}</span>
                        <OldAndNew {...c} />
                        {c.warning && (
                          <span className="mt-1 inline-flex sm:mt-0 sm:ml-3 items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                            <AlertTriangle className="h-3.5 w-3.5" /> {c.warning}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))))}
              </tbody>
            </table>
          </div>
          {sending.length > 0 && (
            <label className="mt-4 flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              <input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} />
              <span>Change {sending.length === 1 ? 'this listing' : `these ${sending.length} listings`} in <b>{account.label}</b> on Flipkart.</span>
            </label>
          )}
        </>
      )}

      {step === 'result' && (
        <>
          <p className="mb-3 text-sm text-slate-600">
            {updated} of {results.length} {results.length === 1 ? 'change' : 'changes'} updated. The app read the values back from Flipkart to check them.
          </p>
          <div>
            <table className="w-full">
              <tbody>
                {results.map((r) => (
                  <tr key={`${r.sku} ${r.kind}`} className="border-t border-slate-100">
                    <td className="td font-medium break-all text-slate-900">{r.sku}</td>
                    <td className="td">
                      <span className="mb-1 block sm:float-right sm:mb-0"><ResultBadge result={r.result} /></span>
                      {FIELDS.filter(([f]) => r[f] !== undefined).map(([f, name]) => (
                        <p key={f}><span className="mr-2 text-slate-500">{name}</span><OldAndNew field={f} from={oldValue(r.sku, f)} to={r[f]} /></p>
                      ))}
                      {r.result === 'accepted' && <p className="mt-1 text-xs text-slate-500">Flipkart accepted it but doesn't show it yet. In about 15 minutes, open Change history and press Check again.</p>}
                      {r.message && <p className="mt-1 text-xs break-words text-slate-500">{r.message}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  )
}
