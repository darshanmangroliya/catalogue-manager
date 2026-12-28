import { useMemo, useRef, useState } from 'react'
import { ClipboardCopy, PackageX, Truck, Undo2, UploadCloud, X } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader.jsx'
import StatCard from '../components/ui/StatCard.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { reportsApi } from '../api/reports.js'
import { analyseReturns, returnsText } from '../utils/meeshoReturns.js'

const errorText = (e) => e?.response?.data?.error?.message || e?.response?.data?.message || e?.message || 'The file could not be read.'

/** One report file picker: { name, rows } or nothing. */
function ReportPicker({ label, hint, file, onPick, onClear, busy }) {
  const input = useRef(null)
  return (
    <div className="card p-4">
      <p className="text-sm font-semibold text-slate-800">{label}</p>
      <p className="mt-1 text-sm text-slate-500">{hint}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input ref={input} type="file" accept=".csv,.xlsx" className="hidden" aria-label={label} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f) }} />
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Spinner className="h-4 w-4" /> : <UploadCloud className="h-4 w-4" />} {file ? 'Pick another file' : 'Pick the file'}
        </button>
        {file && (
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-sm text-slate-700">
            {file.name} · {file.rows.length - 1} rows
            <button type="button" className="text-slate-400 hover:text-red-600" aria-label={`Remove ${file.name}`} onClick={onClear}><X className="h-3.5 w-3.5" /></button>
          </span>
        )}
      </div>
    </div>
  )
}

/**
 * Meesho returns analyser: the returns report from the Supplier Panel (and the orders report, optional) → which
 * sarees come back, why, and what to change in each listing.
 */
export default function MeeshoReturns() {
  const toast = useToast()
  const [returnsFile, setReturnsFile] = useState(null) // { name, rows }
  const [ordersFile, setOrdersFile] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const analysis = useMemo(() => (returnsFile ? analyseReturns(returnsFile.rows, ordersFile?.rows || null) : null), [returnsFile, ordersFile])

  async function pick(kind, f) {
    setError('')
    setBusy(kind)
    try {
      const { rows, truncated } = await reportsApi.table(f)
      const next = { name: f.name, rows }
      if (kind === 'returns') setReturnsFile(next)
      else setOrdersFile(next)
      if (truncated) toast('Only the first 50,000 rows were read. Download a shorter date range for the full picture.', 'info')
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy('')
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(returnsText(analysis))
      toast('Returns analysis copied.', 'info')
    } catch {
      toast('Copy is blocked in this browser. Select the report and copy it by hand.', 'info')
    }
  }

  const a = analysis && !analysis.error ? analysis : null
  const maxGroup = a ? Math.max(...a.groups.map((g) => g.count)) : 1
  return (
    <div className="pb-24">
      <PageHeader title="Meesho Returns" subtitle="See which sarees come back, why, and what to change in each listing. Fewer returns raise your quality score and help every catalogue rank."
        actions={a && <button type="button" className="btn-secondary" onClick={copy}><ClipboardCopy className="h-4 w-4" /> Copy report</button>} />

      <ol className="mb-4 list-decimal space-y-0.5 pl-5 text-sm text-slate-600">
        <li>In the Meesho Supplier Panel, open <b>Returns</b>, pick a date range (the last 30 to 90 days works well) and download the report.</li>
        <li>Optional: open <b>Orders</b> and download the orders report for the same dates. With it the app shows each saree's return rate, not only the count.</li>
        <li>Pick the files below. They are read for this screen only and not saved.</li>
      </ol>
      <div className="grid gap-3 md:grid-cols-2">
        <ReportPicker label="Returns report" hint="Required. CSV or Excel, as downloaded." file={returnsFile} busy={busy === 'returns'}
          onPick={(f) => pick('returns', f)} onClear={() => setReturnsFile(null)} />
        <ReportPicker label="Orders report (optional)" hint="Same dates. Adds return rate, courier return rate and cancellations." file={ordersFile} busy={busy === 'orders'}
          onPick={(f) => pick('orders', f)} onClear={() => setOrdersFile(null)} />
      </div>
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {analysis?.error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{analysis.error}</p>}
      {a && ordersFile && !a.orders && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">The orders file has no SKU and order status columns, so return rates aren't shown. Check it is Meesho's orders report.</p>}

      {a && (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={Undo2} label="Returns" value={a.total.toLocaleString('en-IN')} hint={a.orders ? `of ${a.orders.total.toLocaleString('en-IN')} orders` : 'in the report'} />
            <StatCard icon={PackageX} tone="red" label="Customer returns" value={a.customer.toLocaleString('en-IN')} hint={a.orders?.returnRate !== null && a.orders ? `${a.orders.returnRate}% of shipped orders` : 'the listing can lower these'} />
            <StatCard icon={Truck} tone="amber" label="Courier returns (RTO)" value={a.rto.toLocaleString('en-IN')} hint={a.orders?.rtoRate !== null && a.orders ? `${a.orders.rtoRate}% of shipped orders` : 'parcel not taken by the buyer'} />
            {a.orders && <StatCard icon={X} tone="plum" label="Cancelled orders" value={a.orders.cancelled.toLocaleString('en-IN')} hint={`${a.orders.cancelRate ?? 0}% of orders`} />}
          </div>

          <section className="card mt-6 p-4">
            <h2 className="text-base font-bold text-slate-900">What to do first</h2>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-slate-700">{a.actions.map((x) => <li key={x}>{x}</li>)}</ol>
          </section>

          <section className="card mt-6 p-4">
            <h2 className="text-base font-bold text-slate-900">Why sarees come back</h2>
            <ul className="mt-3 space-y-3">
              {a.groups.map((g) => (
                <li key={g.key}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium text-slate-800">{g.name}</span>
                    <span className="tabular-nums text-slate-500">{g.count} · {g.share}%</span>
                  </div>
                  <div className="mt-1 h-2 rounded bg-slate-100" aria-hidden="true">
                    <div className={`h-2 rounded ${g.rto ? 'bg-amber-400' : 'bg-red-500'}`} style={{ width: `${Math.max(2, (g.count / maxGroup) * 100)}%` }} />
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{g.fix}</p>
                  {g.examples.length > 0 && <p className="mt-0.5 text-xs text-slate-400">e.g. {g.examples.map((x) => `“${x}”`).join(', ')}</p>}
                </li>
              ))}
            </ul>
          </section>

          <section className="card mt-6 overflow-x-auto p-4">
            <h2 className="text-base font-bold text-slate-900">Sarees with the most returns</h2>
            <p className="mt-1 text-sm text-slate-500">{a.orders ? 'Highest return rate first (sarees with at least 5 orders lead).' : 'Most returns first. Add the orders report to see return rates.'}</p>
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="py-1.5 pr-3 font-medium">SKU</th>
                  <th className="py-1.5 pr-3 font-medium">Returns</th>
                  {a.orders && <th className="py-1.5 pr-3 font-medium">Orders</th>}
                  {a.orders && <th className="py-1.5 pr-3 font-medium">Return rate</th>}
                  <th className="py-1.5 pr-3 font-medium">Main reason</th>
                  <th className="py-1.5 pr-3 font-medium">What to change</th>
                </tr>
              </thead>
              <tbody>
                {a.skus.slice(0, 25).map((s) => (
                  <tr key={s.sku} className="border-t border-slate-100 align-top">
                    <td className="py-1.5 pr-3">
                      <span className="font-medium text-slate-800">{s.sku}</span>
                      {s.product && <span className="block max-w-[22rem] truncate text-xs text-slate-500" title={s.product}>{s.product}</span>}
                    </td>
                    <td className="py-1.5 pr-3 tabular-nums">{s.returns}<span className="block text-xs text-slate-500">{s.customer} customer · {s.rto} RTO</span></td>
                    {a.orders && <td className="py-1.5 pr-3 tabular-nums">{s.orders ?? '–'}</td>}
                    {a.orders && <td className="py-1.5 pr-3 tabular-nums">{s.returnRate !== null ? `${s.returnRate}%` : '–'}{s.rtoRate ? <span className="block text-xs text-slate-500">+{s.rtoRate}% RTO</span> : null}</td>}
                    <td className="py-1.5 pr-3">{s.top.name}</td>
                    <td className="py-1.5 pr-3 text-slate-600">{s.fix}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {a.skus.length > 25 && <p className="mt-2 text-xs text-slate-500">Showing 25 of {a.skus.length} SKUs. “Copy report” includes the top 10.</p>}
          </section>
          <p className="mt-4 text-xs text-slate-500">Reasons are grouped by the words in them, so a few may land in the wrong group. Run this again a month after the changes to see if the returns for those sarees went down. To check a listing itself, use “Audit a live Meesho listing” on New Catalogue.</p>
        </>
      )}
    </div>
  )
}
