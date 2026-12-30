import { useCallback, useEffect, useState } from 'react'
import EmptyState from '../components/ui/EmptyState.jsx'
import Pagination from '../components/ui/Pagination.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import SkeletonRows from '../components/ui/SkeletonRows.jsx'
import { apiError } from '../api/client.js'
import { formatDateTime } from '../utils/format.js'
import { flipkartApi } from './api.js'
import { FIELDS, ResultBadge, showValue } from './changeParts.jsx'

const LIMIT = 20

export default function History() {
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  const [checking, setChecking] = useState(null) // id of the change being checked
  const [notes, setNotes] = useState({}) // id -> what Flipkart shows now. Not saved.

  const load = useCallback(async () => {
    setError(null)
    try {
      setData(await flipkartApi.changes(page, LIMIT))
    } catch (err) {
      setError(apiError(err).message)
    }
  }, [page])
  useEffect(() => { load() }, [load])

  const check = async (id) => {
    setChecking(id)
    let note
    try {
      const { result, message } = await flipkartApi.checkChange(id)
      note = message
      setData((old) => ({ ...old, changes: old.changes.map((c) => (c.id === id ? { ...c, result } : c)) }))
    } catch (err) {
      note = apiError(err).message
    }
    setNotes((old) => ({ ...old, [id]: note && `${note} Checked at ${formatDateTime(new Date())}.` }))
    setChecking(null)
  }

  if (error) {
    return (
      <div className="card p-5 text-sm text-red-700" role="alert">
        <p>{error}</p>
        <button className="btn-secondary mt-3" onClick={load}>Try again</button>
      </div>
    )
  }
  if (data && !data.total) {
    return <div className="card"><EmptyState title="No changes yet" message="Price and stock changes you send from Listings appear here." /></div>
  }
  return (
    <>
      <p className="mb-4 text-sm text-slate-500">New values you sent, for every store. Old values are shown only while you review a change, because Flipkart limits saving its data. A change can take about 15 minutes to show on Flipkart.</p>
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="stack-table w-full">
            <thead className="bg-slate-50">
              <tr><th className="th">Time</th><th className="th">Store</th><th className="th">Seller SKU</th><th className="th">New value</th><th className="th">Result</th></tr>
            </thead>
            <tbody>
              {!data && <SkeletonRows rows={5} cols={5} />}
              {data?.changes.map((c) => (
                <tr key={c.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="td whitespace-nowrap" data-label="Time">{formatDateTime(c.at)}</td>
                  <td className="td" data-label="Store">{c.account}</td>
                  <td className="td font-medium break-all text-slate-900 stack-title">{c.sku}</td>
                  <td className="td tabular-nums" data-label="New value">
                    {FIELDS.filter(([f]) => c[f] !== undefined).map(([f, name]) => <p key={f}><span className="text-slate-500">{name}</span> <b className="text-slate-900">{showValue(f, c[f])}</b></p>)}
                  </td>
                  <td className="td" data-label="Result">
                    <div className="flex flex-wrap items-center gap-2">
                      <ResultBadge result={c.result} />
                      {['accepted', 'unknown'].includes(c.result) && (
                        <button className="btn-secondary" disabled={Boolean(checking)} onClick={() => check(c.id)}>
                          {checking === c.id && <Spinner className="h-4 w-4" />} Check again
                        </button>
                      )}
                    </div>
                    {notes[c.id] && <p className="mt-1 max-w-xs text-xs text-slate-500" role="status">{notes[c.id]}</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && (
          <div className="flex justify-end border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
            <Pagination page={page} limit={LIMIT} total={data.total} onPage={setPage} />
          </div>
        )}
      </div>
    </>
  )
}
