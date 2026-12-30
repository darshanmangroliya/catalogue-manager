import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ScanSearch, UploadCloud, Check, ListChecks } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import CataloguePicker, { toCatalogueOption } from '../components/CataloguePicker.jsx'
import DuplicateResultsTable, { DuplicateSummary } from '../components/DuplicateResultsTable.jsx'
import AccountsNotice from '../components/AccountsNotice.jsx'
import { cataloguesApi } from '../api/catalogues.js'
import { duplicatesApi } from '../api/duplicates.js'
import { apiError } from '../api/client.js'

// Check one or more catalogues against your seller accounts, on demand.
// (Bulk Upload runs the same check automatically before every upload.)
export default function DuplicateDetection() {
  const { accounts } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [picked, setPicked] = useState([])
  const [accIds, setAccIds] = useState(null) // null = every active account
  const [running, setRunning] = useState(false)
  const [check, setCheck] = useState(null)

  const active = accounts.filter((a) => a.status === 'active')
  const selected = accIds ?? active.map((a) => a.id)

  // ?cat=<id> opens the page with that catalogue chosen (from the Catalogues page).
  useEffect(() => {
    const id = params.get('cat')
    if (!id) return
    cataloguesApi.get(id).then((c) => setPicked([toCatalogueOption(c)])).catch(() => toast('That catalogue was not found.', 'warning'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggle = (id) => {
    setCheck(null)
    setAccIds(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
  }

  const run = async () => {
    if (running) return
    setRunning(true)
    try {
      setCheck(await duplicatesApi.check(picked.map((o) => o.value), selected))
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setRunning(false)
    }
  }

  const rows = check?.results || []
  const allowed = rows.filter((r) => r.canUpload)

  return (
    <>
      <PageHeader
        title="Duplicate Check"
        subtitle="Is this saree already in my seller accounts?"
        actions={<Link to="/listings" className="btn-secondary"><ListChecks className="h-4 w-4" /> Existing listings</Link>}
      />

      <div className="card mb-6 space-y-5 p-5">
        <div>
          <label className="label" htmlFor="duplicatedetection-1-catalogues-to-check">1. Catalogues to check</label>
          <CataloguePicker id="duplicatedetection-1-catalogues-to-check" isMulti value={picked} onChange={(v) => { setPicked(v || []); setCheck(null) }} placeholder="Search by catalogue code, name or SKU…" />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="label mb-0">2. Seller accounts</span>
            {active.length > 0 && (
              <button className="text-xs font-medium text-indigo-700 hover:underline" onClick={() => { setAccIds(null); setCheck(null) }}>Select all</button>
            )}
          </div>
          <AccountsNotice />
          <div className="flex flex-wrap gap-2">
            {active.map((a) => {
              const on = selected.includes(a.id)
              return (
                <button
                  key={a.id}
                  onClick={() => toggle(a.id)}
                  className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${on ? 'border-indigo-500 bg-indigo-50 text-indigo-900' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
                >
                  <span className={`flex h-4 w-4 items-center justify-center rounded-full ${on ? 'bg-indigo-600 text-white' : 'border border-slate-300'}`}>{on && <Check className="h-3 w-3" />}</span>
                  <MarketplaceTag marketplace={a.marketplace} short />
                  {a.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            Blocked if the account already has the <b>same SKU</b> or the <b>same main (first) photo</b>. Each account is checked on its own, against its{' '}
            <Link to="/listings" className="font-medium text-indigo-700 hover:underline">imported listings</Link> and the catalogues uploaded there from this app.
          </p>
          <button className="btn-primary shrink-0" onClick={run} disabled={running || !picked.length || !selected.length}>
            {running ? <Spinner className="h-4 w-4 text-white" /> : <ScanSearch className="h-4 w-4" />}
            {running ? 'Checking…' : 'Check now'}
          </button>
        </div>
      </div>

      {check && (
        <div className="space-y-4">
          <DuplicateSummary rows={rows} />
          <DuplicateResultsTable rows={rows} />
          {check.skipped?.length > 0 && (
            <p className="text-xs text-slate-500">Skipped: {check.skipped.map((s) => `${s.accountLabel} (${s.reason.toLowerCase()})`).join(', ')}</p>
          )}
          {allowed.length > 0 && (
            <div className="flex justify-end">
              <button
                className="btn-primary"
                onClick={() => navigate('/bulk-upload', { state: { selected: [...new Set(allowed.map((r) => r.catalogueId))], accounts: [...new Set(allowed.map((r) => r.accountId))] } })}
              >
                <UploadCloud className="h-4 w-4" /> Continue to Bulk Upload
              </button>
            </div>
          )}
        </div>
      )}
    </>
  )
}
