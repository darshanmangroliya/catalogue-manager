import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import EmptyState from '../components/ui/EmptyState.jsx'
import Pagination from '../components/ui/Pagination.jsx'
import SearchInput from '../components/ui/SearchInput.jsx'
import Select from '../components/ui/Select.jsx'
import SkeletonRows from '../components/ui/SkeletonRows.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { apiError } from '../api/client.js'

// What the Orders and Returns pages share: the account, the filters, and a table that is read live and never saved.

const LIMIT = 20
const DAY = 24 * 60 * 60 * 1000

/** The day in India, as YYYY-MM-DD. */
export const dayInIndia = (date = new Date()) => new Date(date).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

/** Flipkart's words for people: "ORDERED_BY_MISTAKE" becomes "Ordered by mistake". Normal text stays as it is. */
export function words(text) {
  if (!text) return null
  const plain = /^[A-Z0-9_]+$|_/.test(text) ? text.replaceAll('_', ' ').trim().toLowerCase() : text
  return plain.charAt(0).toUpperCase() + plain.slice(1)
}

function dateProblem({ from, to }) {
  if (!from || !to || from < '2015-01-01' || to > '2100-01-01') return 'Choose both dates.'
  return from > to ? 'The first date must be before the last one.' : null
}

/** `search(accountId, { show, from, to, next })` reads; `rowsOf(answer)` finds the rows in its answer. */
function LiveTable({ account, filter, search, rowsOf, order, noun, columns, Row, note }) {
  const [rows, setRows] = useState(null)
  const [next, setNext] = useState(null)
  const [extra, setExtra] = useState(null) // the note of the last answer
  const [error, setError] = useState(null) // { message, retry }
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [page, setPage] = useState(1)
  const run = useRef(0) // answers to an older refresh are dropped

  const load = useCallback(async (from = null) => {
    const mine = from ? run.current : ++run.current
    setBusy(true)
    setError(null)
    if (!from) {
      setRows(null)
      setNext(null)
      setExtra(null)
      setPage(1)
    }
    try {
      const r = await search(account.accountId, { ...filter, next: from })
      if (mine !== run.current) return
      // An order can move between two pages while they are read, so each one is kept once.
      setRows((old) => [...new Map([...(from ? old : []), ...rowsOf(r)].map((row) => [row.id, row])).values()].sort(order))
      setNext(r.next)
      setExtra((old) => note?.(r) || old)
      if (r.problem) setError({ message: `This list is not complete. ${r.problem}`, retry: () => load(r.next) })
    } catch (err) {
      if (mine === run.current) setError({ message: apiError(err).message, retry: () => load(from) })
    } finally {
      if (mine === run.current) setBusy(false)
    }
  }, [account.accountId, filter, search, rowsOf, order, note])
  useEffect(() => {
    load()
    return () => { run.current += 1 }
  }, [load])

  const q = text.trim().toLowerCase()
  const found = (rows || []).filter((r) => !q || [r.orderId, r.sku].some((v) => v?.toLowerCase().includes(q)))
  return (
    <>
      {error && (
        <div className="card mb-4 flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-red-700" role="alert">
          <p className="min-w-0 break-words">{error.message}</p>
          <button className="btn-secondary" onClick={error.retry}>Try again</button>
        </div>
      )}
      {extra && <p className="mb-4 text-sm text-amber-800">{extra}</p>}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
          <SearchInput value={text} onChange={(v) => { setText(v); setPage(1) }} placeholder="Search order ID or SKU" className="w-full sm:w-72" />
          <button className="btn-secondary ml-auto" onClick={() => load()} disabled={busy}>
            {busy ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />} Refresh
          </button>
        </div>
        {rows && !found.length ? (
          <EmptyState
            title={rows.length ? `None of these ${noun} match` : next ? `No ${noun} loaded yet` : `No ${noun} here`}
            message={rows.length ? `Check the order ID or SKU${next ? ', or load more below' : ''}.` : next ? 'Load more below.' : `Flipkart has none for ${account.label} with this filter.`}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead className="bg-slate-50">
                <tr>{columns.map((c) => <th key={c.name} className={`th ${c.right ? 'text-right' : ''}`}>{c.name}</th>)}</tr>
              </thead>
              <tbody>
                {!rows && !error && <SkeletonRows rows={8} cols={columns.length} />}
                {found.slice((page - 1) * LIMIT, page * LIMIT).map((r) => <Row key={r.id} row={r} />)}
              </tbody>
            </table>
          </div>
        )}
        {rows && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
            {next ? (
              <span className="flex flex-wrap items-center gap-3">
                {rows.length} {noun} are loaded, and there are more.
                <button className="btn-secondary" onClick={() => load(next)} disabled={busy}>Load more</button>
              </span>
            ) : <span>{rows.length} {noun}</span>}
            <Pagination page={page} limit={LIMIT} total={found.length} onPage={setPage} />
          </div>
        )}
      </div>
    </>
  )
}

/**
 * A page with the account, what to show and, where `views[show].dates` names them, two dates (the last 30 days at
 * first). `views` is { [show]: { label, dates, ...props of LiveTable } }.
 */
export default function LivePage({ connections, noun, views, intro, ...table }) {
  const [params, setParams] = useSearchParams()
  const [show, setShow] = useState(Object.keys(views)[0])
  const [dates, setDates] = useState(() => ({ from: dayInIndia(Date.now() - 29 * DAY), to: dayInIndia() }))
  const [filter, setFilter] = useState(() => ({ show, ...dates }))
  const connected = connections.filter((c) => c.status === 'connected' && c.active)
  const account = connected.find((c) => c.accountId === params.get('account')) || connected[0]
  const { label: _label, dates: dateLabel, ...view } = views[filter.show]
  const problem = views[show].dates && dateProblem(dates)

  // Waits until the dates are typed: every new filter costs requests to Flipkart.
  useEffect(() => {
    if (problem) return undefined
    const t = setTimeout(() => setFilter((old) => (old.from === dates.from && old.to === dates.to ? old : { ...old, ...dates })), 700)
    return () => clearTimeout(t)
  }, [dates, problem])

  if (!account) {
    return (
      <div className="card">
        <EmptyState title="No store is connected" message={`Connect a Flipkart store to see its ${noun}.`} action={<Link to="/flipkart-api/connections" className="btn-primary">Connections</Link>} />
      </div>
    )
  }
  const choose = (value) => {
    setShow(value)
    setFilter(dateProblem(dates) ? { ...filter, show: value } : { show: value, ...dates })
  }
  return (
    <>
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="label" htmlFor="fk-account">Flipkart account</label>
          <Select inputId="fk-account" value={account.accountId} onChange={(id) => setParams({ account: id })} options={connected.map((c) => ({ value: c.accountId, label: c.label }))} />
        </div>
        <div>
          <label className="label" htmlFor="fk-show">Show</label>
          <Select inputId="fk-show" value={show} onChange={choose} options={Object.entries(views).map(([value, v]) => ({ value, label: v.label }))} />
        </div>
        {dateLabel && [['from', `${dateLabel} from`], ['to', 'To']].map(([key, name]) => (
          <div key={key}>
            <label className="label" htmlFor={`fk-${key}`}>{name}</label>
            <input id={`fk-${key}`} type="date" className={`input ${problem ? 'input-error' : ''}`} value={dates[key]} onChange={(e) => setDates({ ...dates, [key]: e.target.value })} />
          </div>
        ))}
      </div>
      {problem && <p className="mb-4 text-sm text-red-700" role="alert">{problem}</p>}
      <p className="mb-4 text-sm text-slate-500">Read live from Flipkart for <b className="text-slate-700">{account.label}</b>. Nothing is saved. {intro}</p>
      {/* A new key for another account or filter, so orders of two accounts are never on the page together. */}
      <LiveTable key={`${account.accountId} ${Object.values(filter)}`} account={account} filter={filter} noun={noun} {...table} {...view} />
    </>
  )
}
