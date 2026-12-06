import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ScanSearch, ShieldCheck, ShieldAlert, ShieldQuestion, UploadCloud, Info, ListChecks } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import ProductThumb from '../components/ui/ProductThumb.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import CataloguePicker, { toCatalogueOption } from '../components/CataloguePicker.jsx'
import DuplicateResultsTable from '../components/DuplicateResultsTable.jsx'
import DuplicateReviewModal from '../components/DuplicateReviewModal.jsx'
import { cataloguesApi } from '../api/catalogues.js'
import { duplicatesApi } from '../api/duplicates.js'
import { apiError } from '../api/client.js'

export default function DuplicateDetection() {
  const { accounts } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [picked, setPicked] = useState(null)
  const [accIds, setAccIds] = useState(null) // null = all active (until the user changes it)
  const [running, setRunning] = useState(false)
  const [check, setCheck] = useState(null)
  const [reviewKey, setReviewKey] = useState(null)

  const activeIds = accounts.filter((a) => a.status === 'active').map((a) => a.id)
  const selected = accIds ?? activeIds
  const cat = picked?.catalogue

  // ?cat=<id> opens the page with that catalogue chosen (from the Catalogues page).
  useEffect(() => {
    const id = params.get('cat')
    if (!id) return
    cataloguesApi.get(id).then((c) => setPicked(toCatalogueOption(c))).catch(() => toast('That catalogue was not found.', 'warning'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const run = async () => {
    if (running) return // one check at a time; the API also ignores repeats of the same request
    if (!cat) return toast('Choose a catalogue first.', 'warning')
    if (!selected.length) return toast('Select at least one seller account.', 'warning')
    setRunning(true)
    try {
      const res = await duplicatesApi.check([cat.id], selected)
      setCheck(res)
      const { exists, possible } = res.summary
      toast(`${res.results.length} account(s) checked · ${exists} blocked · ${possible} to review`, exists || possible ? 'warning' : 'success', 'Duplicate check finished')
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setRunning(false)
    }
  }

  const rows = check?.results || []
  const updateRow = (row) => setCheck((c) => ({ ...c, results: c.results.map((r) => (r.key === row.key ? row : r)) }))
  const reviewRow = rows.find((r) => r.key === reviewKey) || null
  const count = (s) => rows.filter((r) => r.status === s).length
  const allowed = rows.filter((r) => r.action === 'Allow')

  return (
    <>
      <PageHeader
        title="Duplicate Detection"
        subtitle="Checks each seller account on its own before anything is uploaded"
        actions={<Link to="/listings" className="btn-secondary"><ListChecks className="h-4 w-4" /> Existing listings</Link>}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[340px_1fr]">
        <div className="space-y-4">
          <div className="card p-4">
            <label className="label">Catalogue</label>
            <CataloguePicker value={picked} onChange={(o) => { setPicked(o); setCheck(null) }} />
            {cat && (
              <div className="mt-3 flex items-center gap-3 rounded-lg bg-slate-50 p-3">
                <ProductThumb product={{ hex: cat.product?.colourHex }} src={cat.coverImage?.thumbUrl} />
                <div className="min-w-0 text-sm">
                  <p className="truncate font-medium text-slate-900">{cat.product?.name}</p>
                  <p className="font-mono text-xs text-slate-500">SKU {cat.product?.sku} · {cat.status}</p>
                </div>
              </div>
            )}
          </div>
          <div className="card p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="label mb-0">Seller accounts</span>
              <button className="text-xs font-medium text-indigo-600 hover:underline" onClick={() => setAccIds(null)}>All active</button>
            </div>
            {accounts.length === 0 && <p className="text-sm text-slate-500">Add your seller accounts first on the <Link className="text-indigo-600 hover:underline" to="/accounts">Seller Accounts</Link> page.</p>}
            <div className="space-y-1.5">
              {accounts.map((a) => (
                <label key={a.id} className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-sm ${a.status === 'inactive' ? 'cursor-not-allowed border-slate-100 opacity-50' : 'cursor-pointer border-slate-200 hover:bg-slate-50'}`}>
                  <input
                    type="checkbox"
                    className="rounded border-slate-300"
                    disabled={a.status === 'inactive'}
                    checked={selected.includes(a.id)}
                    onChange={() => { setCheck(null); setAccIds(selected.includes(a.id) ? selected.filter((x) => x !== a.id) : [...selected, a.id]) }}
                  />
                  <MarketplaceTag marketplace={a.marketplace} short />
                  <span className="flex-1">{a.label}</span>
                  {a.status === 'inactive' && <span className="text-xs">inactive</span>}
                </label>
              ))}
            </div>
            <button className="btn-primary mt-4 w-full" onClick={run} disabled={running || !cat}>
              {running ? <Spinner className="h-4 w-4 text-white" /> : <ScanSearch className="h-4 w-4" />}
              {running ? `Checking ${selected.length} account(s)…` : 'Run duplicate check'}
            </button>
          </div>
          <div className="card p-4 text-sm text-slate-600">
            <p className="mb-2 flex items-center gap-2 font-medium text-slate-800"><Info className="h-4 w-4" /> How the check works</p>
            <ul className="list-disc space-y-1 pl-5 text-xs">
              <li>Each account is checked on its own. Being live in Flipkart Account 1 never blocks Flipkart Account 2.</li>
              <li><b>Already Exists</b>: a listing in that account uses the internal SKU as its seller SKU, is linked to this catalogue, or you confirmed it is the same product.</li>
              <li><b>Possible Duplicate</b>: a near-identical photo of another catalogue listed there, a seller SKU that differs only in symbols, or a very similar title. A warning only: you decide.</li>
              <li>The check only knows the listings recorded in the app. <Link to="/listings" className="text-indigo-600 hover:underline">Import each account's existing listings</Link> so nothing is missed.</li>
            </ul>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            {[
              ['Already Exists', ShieldAlert, 'text-red-600 bg-red-50'],
              ['New Catalogue', ShieldCheck, 'text-green-600 bg-green-50'],
              ['Possible Duplicate', ShieldQuestion, 'text-amber-600 bg-amber-50'],
            ].map(([k, Icon, cls]) => (
              <div key={k} className="card flex items-center gap-3 p-4">
                <div className={`rounded-lg p-2 ${cls}`}><Icon className="h-5 w-5" /></div>
                <div>
                  <p className="text-xl font-semibold text-slate-900">{check ? count(k) : '–'}</p>
                  <p className="text-xs text-slate-500">{k}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="font-semibold text-slate-900">Account-wise results</h2>
              {check && (
                <button
                  className="btn-primary"
                  disabled={!allowed.length}
                  onClick={() => navigate('/bulk-upload', { state: { selected: [cat.id], accounts: allowed.map((r) => r.accountId) } })}
                >
                  <UploadCloud className="h-4 w-4" /> Continue with {allowed.length} allowed
                </button>
              )}
            </div>
            {running ? (
              <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500"><Spinner className="h-5 w-5 text-indigo-600" /> Checking SKU, listing IDs and photos…</div>
            ) : (
              <DuplicateResultsTable rows={rows} onReview={(r) => setReviewKey(r.key)} empty="Choose a catalogue and accounts, then run the check." />
            )}
            {check?.skipped?.length > 0 && (
              <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">Skipped: {check.skipped.map((s) => `${s.accountLabel} (${s.reason.toLowerCase()})`).join(', ')}</p>
            )}
          </div>
        </div>
      </div>

      <DuplicateReviewModal row={reviewRow} onClose={() => setReviewKey(null)} onChange={updateRow} />
    </>
  )
}
