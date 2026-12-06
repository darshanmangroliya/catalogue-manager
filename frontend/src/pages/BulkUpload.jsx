import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Check, ChevronRight, ChevronLeft, FileSpreadsheet, PlugZap, Lock, Construction } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Badge from '../components/ui/Badge.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import ProductThumb from '../components/ui/ProductThumb.jsx'
import SearchInput from '../components/ui/SearchInput.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import SkeletonRows from '../components/ui/SkeletonRows.jsx'
import DuplicateResultsTable from '../components/DuplicateResultsTable.jsx'
import DuplicateReviewModal from '../components/DuplicateReviewModal.jsx'
import AccountsNotice from '../components/AccountsNotice.jsx'
import { cataloguesApi } from '../api/catalogues.js'
import { duplicatesApi } from '../api/duplicates.js'
import { apiError } from '../api/client.js'
import useDebounced from '../utils/useDebounced.js'
import { formatINR } from '../utils/format.js'

const STEPS = ['Catalogues', 'Marketplace', 'Accounts', 'Duplicate check', 'Upload']

function Stepper({ step }) {
  return (
    <ol className="card mb-6 flex items-center gap-2 overflow-x-auto p-4">
      {STEPS.map((s, i) => (
        <li key={s} className="flex shrink-0 items-center gap-2">
          <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
            i < step ? 'bg-indigo-600 text-white' : i === step ? 'bg-indigo-100 text-indigo-700 ring-2 ring-indigo-600' : 'bg-slate-100 text-slate-500'
          }`}>
            {i < step ? <Check className="h-4 w-4" /> : i + 1}
          </span>
          <span className={`text-sm font-medium ${i === step ? 'text-slate-900' : 'text-slate-500'}`}>{s}</span>
          {i < STEPS.length - 1 && <ChevronRight className="mx-1 h-4 w-4 text-slate-300" />}
        </li>
      ))}
    </ol>
  )
}

export default function BulkUpload() {
  const { accounts } = useApp()
  const toast = useToast()
  const pre = useLocation().state || {}
  const preAccounts = pre.accounts || []

  const [step, setStep] = useState(0)
  const [chosen, setChosen] = useState({}) // id -> catalogue
  const [markets, setMarkets] = useState(() => {
    const m = [...new Set(accounts.filter((a) => preAccounts.includes(a.id)).map((a) => a.marketplace))]
    return m.length ? m : ['Flipkart']
  })
  const [accIds, setAccIds] = useState(preAccounts)
  const [q, setQ] = useState('')
  const search = useDebounced(q)
  const [list, setList] = useState(null)
  const [listError, setListError] = useState(null)
  const [checking, setChecking] = useState(false)
  const [check, setCheck] = useState(null)
  const [reviewKey, setReviewKey] = useState(null)

  // Ready catalogues only: drafts can't be uploaded.
  useEffect(() => {
    let live = true
    setListError(null)
    cataloguesApi
      .list({ status: 'Ready', q: search || undefined, limit: 100 })
      .then((res) => live && setList(res))
      .catch((err) => live && setListError(apiError(err).message))
    return () => { live = false }
  }, [search])

  // Catalogues passed in from Duplicate Detection.
  useEffect(() => {
    if (!pre.selected?.length) return
    Promise.all(pre.selected.map((id) => cataloguesApi.get(id).catch(() => null))).then((cats) =>
      setChosen(Object.fromEntries(cats.filter((c) => c && c.status === 'Ready').map((c) => [c.id, c]))),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const catIds = Object.keys(chosen)
  const chosenAccounts = accounts.filter((a) => accIds.includes(a.id) && markets.includes(a.marketplace) && a.status === 'active')
  const toggleCat = (c) => setChosen((s) => { const n = { ...s }; if (n[c.id]) delete n[c.id]; else n[c.id] = c; return n })

  const rows = check?.results || []
  const eligible = useMemo(() => rows.filter((r) => r.canUpload), [rows])
  const reviewRow = rows.find((r) => r.key === reviewKey) || null
  const updateRow = (row) => setCheck((c) => ({ ...c, results: c.results.map((r) => (r.key === row.key ? row : r)) }))

  const runCheck = async () => {
    if (checking) return
    setStep(3)
    setChecking(true)
    setCheck(null)
    try {
      setCheck(await duplicatesApi.check(catIds, chosenAccounts.map((a) => a.id)))
    } catch (err) {
      toast(apiError(err).message, 'error')
      setStep(2)
    } finally {
      setChecking(false)
    }
  }

  const canNext = [catIds.length > 0, markets.length > 0, chosenAccounts.length > 0, !checking && eligible.length > 0][step]
  const count = (s) => rows.filter((r) => r.status === s).length

  return (
    <>
      <PageHeader title="Bulk Catalogue Upload" subtitle="Pick catalogues and accounts, check for duplicates, then upload only what is allowed" />
      <Stepper step={step} />

      {step === 0 && (
        <div className="card overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
            <SearchInput value={q} onChange={setQ} placeholder="Search Ready catalogues…" className="sm:w-80" />
            <span className="text-sm text-slate-600">{catIds.length} selected</span>
          </div>
          {listError && <p className="p-4 text-sm text-red-600">{listError}</p>}
          {!list && !listError && <table className="w-full"><tbody><SkeletonRows rows={5} cols={3} /></tbody></table>}
          {list && list.catalogues.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-slate-500">
              No Ready catalogues{search ? ' match your search' : ''}. Finish a draft (all details and 3 photos) and mark it Ready on the <Link className="text-indigo-600 hover:underline" to="/catalogues">Catalogues</Link> page.
            </p>
          )}
          <div className="max-h-[480px] divide-y divide-slate-100 overflow-y-auto">
            {list?.catalogues.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-4 px-4 py-3 hover:bg-slate-50">
                <input type="checkbox" className="rounded border-slate-300" checked={!!chosen[c.id]} onChange={() => toggleCat(c)} />
                <ProductThumb product={{ hex: c.product.colourHex }} src={c.coverImage?.thumbUrl} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{c.product.name}</p>
                  <p className="font-mono text-xs text-slate-500">{c.catalogueCode} · {c.product.sku} · {formatINR(c.product.price)}</p>
                </div>
                <Badge status={c.status} />
              </label>
            ))}
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {['Flipkart', 'Meesho'].map((m) => {
            const on = markets.includes(m)
            const n = accounts.filter((a) => a.marketplace === m && a.status === 'active').length
            return (
              <button key={m} onClick={() => setMarkets((s) => (on ? s.filter((x) => x !== m) : [...s, m]))} className={`card flex items-start gap-4 p-5 text-left transition ${on ? 'border-indigo-500 ring-2 ring-indigo-100' : 'hover:border-slate-300'}`}>
                <span className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded border ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300'}`}>{on && <Check className="h-3.5 w-3.5" />}</span>
                <div>
                  <MarketplaceTag marketplace={m} />
                  <p className="mt-2 font-semibold text-slate-900">{m}</p>
                  <p className="text-sm text-slate-500">{n} active account{n !== 1 && 's'}</p>
                </div>
              </button>
            )
          })}
        </div>
      )}

      {step === 2 && (
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm text-slate-600">Choose the accounts to upload to. Inactive accounts are hidden.</p>
            <button className="text-sm font-medium text-indigo-600 hover:underline" onClick={() => setAccIds(accounts.filter((a) => a.status === 'active' && markets.includes(a.marketplace)).map((a) => a.id))}>Select all</button>
          </div>
          <AccountsNotice marketplaces={markets} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {accounts.filter((a) => markets.includes(a.marketplace) && a.status === 'active').map((a) => {
              const on = accIds.includes(a.id)
              return (
                <button key={a.id} onClick={() => setAccIds((s) => (on ? s.filter((x) => x !== a.id) : [...s, a.id]))} className={`flex items-center gap-3 rounded-xl border p-4 text-left ${on ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <span className={`flex h-5 w-5 items-center justify-center rounded border ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300'}`}>{on && <Check className="h-3.5 w-3.5" />}</span>
                  <div>
                    <div className="flex items-center gap-2"><MarketplaceTag marketplace={a.marketplace} short /><span className="font-medium text-slate-900">{a.label}</span></div>
                    <p className="text-xs text-slate-500">{a.storeName} · {a.sellerId}</p>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="card overflow-hidden">
          {checking || !check ? (
            <div className="flex flex-col items-center justify-center py-20">
              <Spinner className="h-8 w-8 text-indigo-600" />
              <p className="mt-3 font-medium text-slate-800">Checking {catIds.length} catalogue(s) in {chosenAccounts.length} account(s)…</p>
              <p className="text-sm text-slate-500">SKU, listing ID and photo similarity, one account at a time</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-4 border-b border-slate-200 px-4 py-3 text-sm">
                <span><b className="text-green-700">{count('New Catalogue')}</b> new</span>
                <span><b className="text-red-700">{count('Already Exists')}</b> already exist (blocked)</span>
                <span><b className="text-amber-700">{count('Possible Duplicate')}</b> possible duplicates (verify them to include)</span>
                <span className="ml-auto font-medium text-slate-800">{eligible.length} allowed</span>
              </div>
              <DuplicateResultsTable rows={rows} showCatalogue onReview={(r) => setReviewKey(r.key)} empty="Nothing to check." />
            </>
          )}
        </div>
      )}

      {step === 4 && (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-3">
            <div className="card flex items-start gap-3 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <Construction className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-medium">Uploading comes in Phase 5</p>
                <p>The duplicate check above is real. Creating the marketplace files and tracking uploads is the next phase, so nothing is uploaded or marked as uploaded yet.</p>
              </div>
            </div>
            <div className="card flex w-full items-start gap-4 p-5 opacity-70">
              <FileSpreadsheet className="h-6 w-6 text-green-600" />
              <div>
                <p className="font-semibold text-slate-900">Excel / CSV export <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">Phase 5</span></p>
                <p className="text-sm text-slate-500">One file per account. You upload it in the seller panel, then confirm here with the listing ID.</p>
              </div>
            </div>
            <div className="card flex w-full items-start gap-4 p-5 opacity-60">
              <PlugZap className="h-6 w-6 text-slate-400" />
              <div>
                <p className="font-semibold text-slate-900">Marketplace API <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">Not available</span></p>
                <p className="text-sm text-slate-500">Only if an official Flipkart or Meesho API is confirmed for your accounts.</p>
              </div>
            </div>
          </div>
          <div className="card h-fit p-5">
            <p className="text-sm text-slate-500">Allowed to upload</p>
            <p className="text-3xl font-semibold text-slate-900">{eligible.length}</p>
            <p className="text-sm text-slate-500">catalogue × account pairs in {new Set(eligible.map((r) => r.accountId)).size} account(s)</p>
            <ul className="mt-3 space-y-1 text-xs text-slate-600">
              {[...Map.groupBy(eligible, (r) => r.accountLabel)].map(([label, rs]) => (
                <li key={label} className="flex justify-between"><span>{label}</span><span>{rs.length}</span></li>
              ))}
            </ul>
            <button className="btn-primary mt-4 w-full" disabled>
              <Lock className="h-4 w-4" /> Upload (Phase 5)
            </button>
          </div>
        </div>
      )}

      <div className="mt-6 flex justify-between">
        <button className="btn-secondary" disabled={step === 0 || checking} onClick={() => setStep(step - 1)}><ChevronLeft className="h-4 w-4" /> Back</button>
        {step < 4 && (
          <button className="btn-primary" disabled={!canNext} onClick={() => (step === 2 ? runCheck() : setStep(step + 1))}>
            {step === 2 ? 'Run duplicate check' : step === 3 ? `Continue with ${eligible.length}` : 'Next'} <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>

      <DuplicateReviewModal row={reviewRow} onClose={() => setReviewKey(null)} onChange={updateRow} />
    </>
  )
}
