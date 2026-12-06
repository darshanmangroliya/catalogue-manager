import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Check, ChevronRight, ChevronLeft, FileSpreadsheet, PlugZap, Download, CheckCircle2, Lock, AlertTriangle } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Badge from '../components/ui/Badge.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import ProductThumb from '../components/ui/ProductThumb.jsx'
import SearchInput from '../components/ui/SearchInput.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import Modal from '../components/ui/Modal.jsx'
import { runChecks, DUP } from '../utils/duplicateCheck.js'
import { downloadCsv, productToRow } from '../utils/csvExport.js'
import { formatINR, sleep } from '../utils/format.js'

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
  const { catalogues, accounts, productById, dupOverrides, recordUploads, updateHistory, syncListing, history } = useApp()
  const toast = useToast()
  const location = useLocation()
  const pre = location.state || {}

  const preAccounts = pre.accounts || []
  const [step, setStep] = useState(0)
  const [catIds, setCatIds] = useState(pre.selected || [])
  const [markets, setMarkets] = useState(() => {
    const m = [...new Set(accounts.filter((a) => preAccounts.includes(a.id)).map((a) => a.marketplace))]
    return m.length ? m : ['Flipkart']
  })
  const [accIds, setAccIds] = useState(preAccounts)
  const [q, setQ] = useState('')
  const [checking, setChecking] = useState(false)
  const [include, setInclude] = useState({}) // key -> bool
  const [method, setMethod] = useState('csv')
  const [uploading, setUploading] = useState(false)
  const [uploadPct, setUploadPct] = useState(0)
  const [results, setResults] = useState(null)
  const [confirmRow, setConfirmRow] = useState(null)
  const [listingId, setListingId] = useState('')

  const chosenCats = catalogues.filter((c) => catIds.includes(c.id))
  const chosenAccounts = accounts.filter((a) => accIds.includes(a.id) && markets.includes(a.marketplace))

  const checkRows = useMemo(
    () =>
      runChecks({
        catalogues: chosenCats,
        products: chosenCats.map((c) => productById(c.productId)),
        accounts: chosenAccounts,
        overrides: dupOverrides,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catIds, accIds, markets, dupOverrides, catalogues],
  )

  const isIncluded = (r) => include[r.key] ?? r.action === 'Allow'
  const eligible = checkRows.filter((r) => r.action !== 'Block' && isIncluded(r))

  const goCheck = async () => {
    setStep(3)
    setChecking(true)
    await sleep(1200)
    setChecking(false)
  }

  const startUpload = async () => {
    if (uploading) return
    setUploading(true)
    for (let p = 0; p <= 100; p += 10) {
      setUploadPct(p)
      await sleep(120)
    }
    const entries = eligible.map((r) => {
      const fail = r.account.connection === 'error'
      return {
        catalogueId: r.catalogue.id,
        accountId: r.account.id,
        sku: r.product.sku,
        method: 'CSV Export',
        status: fail ? 'Failed' : 'Pending',
        error: fail ? "Pre-upload validation: Flipkart Account 3 template needs 'Occasion' and images of 1000×1000 px or more." : null,
        response: fail
          ? { errorCode: 'PRE_VALIDATION_FAILED' }
          : { file: `${r.account.marketplace.toLowerCase()}_${r.account.id}_${new Date().toISOString().slice(0, 10)}.csv`, rows: 1 },
      }
    })
    recordUploads(entries)
    setResults(entries.map((e) => ({ ...e, account: accounts.find((a) => a.id === e.accountId), product: productById(catalogues.find((c) => c.id === e.catalogueId).productId) })))
    setUploading(false)
    const failed = entries.filter((e) => e.status === 'Failed').length
    toast(
      `${entries.length - failed} file(s) ready for manual upload${failed ? `, ${failed} failed validation` : ''}.`,
      failed ? 'warning' : 'success',
      'Export finished',
    )
  }

  const downloadFor = (accountId) => {
    const rows = results.filter((r) => r.accountId === accountId && r.status !== 'Failed')
    const a = accounts.find((x) => x.id === accountId)
    downloadCsv(`${a.marketplace}_${a.label.replace(/\s+/g, '_')}.csv`, rows.map((r) => productToRow(r.product, a)))
  }

  const confirmUploaded = () => {
    if (!listingId.trim()) return
    const h = history.find((x) => x.catalogueId === confirmRow.catalogueId && x.accountId === confirmRow.accountId)
    if (h) updateHistory(h.id, { status: 'Uploaded', listingId, response: { ...h.response, confirmedBy: 'manual', listingId } })
    syncListing(confirmRow.catalogueId, confirmRow.accountId, { status: 'Uploaded', listingId })
    setResults((rs) => rs.map((r) => (r === confirmRow ? { ...r, status: 'Uploaded', listingId } : r)))
    toast(`Marked as uploaded in ${confirmRow.account.label}.`)
    setConfirmRow(null)
    setListingId('')
  }

  const uploadable = catalogues.filter((c) => productById(c.productId))
  const visibleCats = uploadable.filter((c) => {
    const p = productById(c.productId)
    return (c.id + p.name + p.sku).toLowerCase().includes(q.toLowerCase())
  })

  const canNext = [catIds.length > 0, markets.length > 0, chosenAccounts.length > 0, !checking && eligible.length > 0][step]

  return (
    <>
      <PageHeader title="Bulk Catalogue Upload" subtitle="Pick catalogues and accounts, check for duplicates, then upload only what is allowed" />
      <Stepper step={step} />

      {step === 0 && (
        <div className="card overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
            <SearchInput value={q} onChange={setQ} placeholder="Search catalogues…" className="sm:w-80" />
            <span className="text-sm text-slate-600">{catIds.length} selected</span>
          </div>
          <div className="max-h-[480px] divide-y divide-slate-100 overflow-y-auto">
            {visibleCats.map((c) => {
              const p = productById(c.productId)
              const draft = c.status === 'Draft'
              return (
                <label key={c.id} className={`flex items-center gap-4 px-4 py-3 ${draft ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-slate-50'}`}>
                  <input type="checkbox" className="rounded border-slate-300" disabled={draft} checked={catIds.includes(c.id)} onChange={() => setCatIds((s) => (s.includes(c.id) ? s.filter((x) => x !== c.id) : [...s, c.id]))} />
                  <ProductThumb product={p} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{p.name}</p>
                    <p className="font-mono text-xs text-slate-500">{c.id} · {p.sku} · {formatINR(p.price)}</p>
                  </div>
                  <Badge status={c.status} />
                  {draft && <span className="hidden text-xs text-slate-500 sm:block">Finish the draft first</span>}
                </label>
              )
            })}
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
          {checking ? (
            <div className="flex flex-col items-center justify-center py-20">
              <Spinner className="h-8 w-8 text-indigo-600" />
              <p className="mt-3 font-medium text-slate-800">Checking {chosenCats.length} catalogue(s) in {chosenAccounts.length} account(s)…</p>
              <p className="text-sm text-slate-500">SKU, listing ID and image hash, one account at a time</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-4 border-b border-slate-200 px-4 py-3 text-sm">
                <span><b className="text-green-700">{checkRows.filter((r) => r.status === DUP.NEW).length}</b> new</span>
                <span><b className="text-red-700">{checkRows.filter((r) => r.status === DUP.EXISTS).length}</b> already exist (blocked)</span>
                <span><b className="text-amber-700">{checkRows.filter((r) => r.status === DUP.POSSIBLE).length}</b> possible duplicates (excluded unless you tick them)</span>
                <span className="ml-auto font-medium text-slate-800">{eligible.length} will be uploaded</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[800px]">
                  <thead className="bg-slate-50"><tr><th className="th w-10" /><th className="th">Catalogue</th><th className="th">Seller account</th><th className="th">Status</th><th className="th">Reason</th><th className="th">Action</th></tr></thead>
                  <tbody>
                    {checkRows.map((r) => (
                      <tr key={r.key} className={`border-t border-slate-100 ${r.action === 'Block' ? 'bg-red-50/30' : ''}`}>
                        <td className="td">
                          {r.action === 'Block' ? <Lock className="h-4 w-4 text-slate-400" /> : (
                            <input type="checkbox" className="rounded border-slate-300" checked={isIncluded(r)} onChange={(e) => setInclude({ ...include, [r.key]: e.target.checked })} />
                          )}
                        </td>
                        <td className="td"><p className="font-medium text-slate-900">{r.catalogue.id}</p><p className="max-w-[220px] truncate text-xs text-slate-500">{r.product.name}</p></td>
                        <td className="td"><div className="flex items-center gap-2"><MarketplaceTag marketplace={r.account.marketplace} short />{r.account.label}</div></td>
                        <td className="td"><Badge status={r.status} /></td>
                        <td className="td text-xs text-slate-600">{r.matchedBy}<br /><span className="text-slate-400">{r.detail}</span></td>
                        <td className="td"><Badge status={r.action}>{r.action}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {step === 4 && !results && (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-3">
            <p className="text-sm font-medium text-slate-700">Upload method</p>
            <button onClick={() => setMethod('csv')} className={`card flex w-full items-start gap-4 p-5 text-left ${method === 'csv' ? 'border-indigo-500 ring-2 ring-indigo-100' : ''}`}>
              <FileSpreadsheet className="h-6 w-6 text-green-600" />
              <div>
                <p className="font-semibold text-slate-900">Excel / CSV export <span className="ml-1 rounded bg-green-50 px-1.5 py-0.5 text-xs text-green-700">Free · works now</span></p>
                <p className="text-sm text-slate-500">Creates one file per account. You upload it in the seller panel, then confirm here with the listing ID.</p>
              </div>
            </button>
            <div className="card flex w-full cursor-not-allowed items-start gap-4 p-5 opacity-60">
              <PlugZap className="h-6 w-6 text-slate-400" />
              <div>
                <p className="font-semibold text-slate-900">Marketplace API <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">Not available</span></p>
                <p className="text-sm text-slate-500">Only if an official Flipkart or Meesho API is confirmed for your accounts. We check this before Phase 5.</p>
              </div>
            </div>
          </div>
          <div className="card h-fit p-5">
            <p className="text-sm text-slate-500">Ready to export</p>
            <p className="text-3xl font-semibold text-slate-900">{eligible.length}</p>
            <p className="text-sm text-slate-500">catalogue × account pairs to {new Set(eligible.map((r) => r.account.id)).size} account(s)</p>
            {uploading && (
              <div className="mt-4">
                <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-indigo-600 transition-all" style={{ width: `${uploadPct}%` }} /></div>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500"><Lock className="h-3 w-3" /> Locked: clicking again will not send a second request.</p>
              </div>
            )}
            <button className="btn-primary mt-4 w-full" disabled={uploading || !eligible.length} onClick={startUpload}>
              {uploading ? <Spinner className="h-4 w-4 text-white" /> : <FileSpreadsheet className="h-4 w-4" />}
              {uploading ? `Preparing… ${uploadPct}%` : 'Upload eligible catalogues'}
            </button>
          </div>
        </div>
      )}

      {step === 4 && results && (
        <div className="space-y-4">
          <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <CheckCircle2 className="h-6 w-6 text-green-600" />
            <div className="flex-1 text-sm">
              <p className="font-medium text-slate-900">Files are ready. Nothing is marked uploaded until you confirm it.</p>
              <p className="text-slate-500">Download each account's file, upload it in that seller panel, then click “Confirm uploaded”.</p>
            </div>
            <Link to="/history" className="btn-secondary">Open upload history</Link>
          </div>
          {[...new Set(results.map((r) => r.accountId))].map((accId) => {
            const rs = results.filter((r) => r.accountId === accId)
            const a = rs[0].account
            return (
              <div key={accId} className="card overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                  <div className="flex items-center gap-2"><MarketplaceTag marketplace={a.marketplace} /><span className="font-semibold text-slate-900">{a.label}</span></div>
                  <button className="btn-secondary" disabled={rs.every((r) => r.status === 'Failed')} onClick={() => downloadFor(accId)}><Download className="h-4 w-4" /> Download CSV</button>
                </div>
                {rs.map((r) => (
                  <div key={r.catalogueId} className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3 last:border-0 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900">{r.catalogueId} · {r.product.name}</p>
                      {r.error && <p className="flex items-start gap-1 text-xs text-red-600"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{r.error}</p>}
                      {r.listingId && <p className="font-mono text-xs text-green-700">Listing {r.listingId}</p>}
                    </div>
                    <Badge status={r.status} />
                    {r.status === 'Pending' && <button className="btn-primary text-xs" onClick={() => setConfirmRow(r)}>Confirm uploaded</button>}
                    {r.status === 'Failed' && <Link to="/history?status=Failed" className="btn-secondary text-xs">Fix &amp; retry</Link>}
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      )}

      {!results && (
        <div className="mt-6 flex justify-between">
          <button className="btn-secondary" disabled={step === 0 || uploading} onClick={() => setStep(step - 1)}><ChevronLeft className="h-4 w-4" /> Back</button>
          {step < 4 && (
            <button className="btn-primary" disabled={!canNext} onClick={() => (step === 2 ? goCheck() : setStep(step + 1))}>
              {step === 2 ? 'Run duplicate check' : step === 3 ? `Continue with ${eligible.length}` : 'Next'} <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      <Modal
        open={!!confirmRow}
        onClose={() => setConfirmRow(null)}
        title="Confirm upload"
        subtitle={confirmRow && `${confirmRow.catalogueId} in ${confirmRow.account.label}`}
        size="sm"
        footer={<><button className="btn-secondary" onClick={() => setConfirmRow(null)}>Cancel</button><button className="btn-primary" disabled={!listingId.trim()} onClick={confirmUploaded}>Mark as uploaded</button></>}
      >
        <label className="label">Marketplace listing ID *</label>
        <input className="input font-mono" value={listingId} onChange={(e) => setListingId(e.target.value)} placeholder={confirmRow?.account.marketplace === 'Flipkart' ? 'LSTSAR…' : 'MS-…'} />
        <p className="mt-2 text-xs text-slate-500">Copy it from the seller panel after the listing goes live. The ID is used later to detect duplicates.</p>
      </Modal>
    </>
  )
}
