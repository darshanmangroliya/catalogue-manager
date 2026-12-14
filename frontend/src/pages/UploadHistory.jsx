import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Clock, Download, FileCheck2, FileSpreadsheet, History as HistoryIcon, LogOut, Pencil, Plus, RefreshCw, RotateCcw, UploadCloud } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Badge from '../components/ui/Badge.jsx'
import Select from '../components/ui/Select.jsx'
import SearchInput from '../components/ui/SearchInput.jsx'
import Pagination from '../components/ui/Pagination.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import { FixRowModal, MarkLiveModal, MarkUploadedModal, QcResultModal } from '../components/upload/UploadDialogs.jsx'
import Modal from '../components/ui/Modal.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { builderApi } from '../api/templates.js'
import { apiError } from '../api/client.js'

const STATUSES = [
  { status: 'Not uploaded', icon: FileSpreadsheet, hint: 'Made, not on the panel yet' },
  { status: 'Waiting for QC', icon: Clock, hint: 'Uploaded, QC not done' },
  { status: 'Needs fixing', icon: AlertTriangle, hint: 'QC refused some sarees' },
  { status: 'Partly live', icon: CheckCircle2, hint: 'Some sarees passed QC' },
  { status: 'Live', icon: CheckCircle2, hint: 'Every saree is live' },
]

export const EVENT_LABELS = {
  made: 'File made',
  downloaded: 'Downloaded',
  uploaded: 'Marked uploaded',
  'not-uploaded': 'Marked not uploaded',
  remade: 'Remade',
  live: 'Live sarees updated',
  'left-out': 'Left out of the catalogue',
  released: 'Saree released',
  'qc-result': 'QC result read',
  fixed: 'Saree fixed',
  retried: 'Retry',
}

const when = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')

// Every file made on New Catalogue, per seller account, with where it is: made → uploaded on the seller panel →
// live. Neither marketplace lets an app upload new listings, so the upload itself is done on the panel.
export default function UploadHistory() {
  const { accounts } = useApp()
  const toast = useToast()
  const [f, setF] = useState({ account: '', status: '', q: '' })
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [open, setOpen] = useState(null)
  const [uploading, setUploading] = useState(null)
  const [living, setLiving] = useState(null)
  const [undoing, setUndoing] = useState(null)
  const [qc, setQc] = useState(null)
  const [fixing, setFixing] = useState(null) // { batch, sku }
  const [retrying, setRetrying] = useState(null) // batch id while running
  const [retryAsk, setRetryAsk] = useState(null) // { batch, warnings?, fields?, values? }
  const [releasing, setReleasing] = useState(null) // { batch, sku }
  const [releaseBusy, setReleaseBusy] = useState(false)

  const load = useCallback(() => {
    builderApi.uploads({ ...f, page, limit: 25 })
      .then((d) => { setData(d); setError(null) })
      .catch((err) => setError(apiError(err).message))
  }, [f, page])
  useEffect(() => { const t = setTimeout(load, f.q ? 250 : 0); return () => clearTimeout(t) }, [load, f.q])

  const set = (patch) => { setF((x) => ({ ...x, ...patch })); setPage(1) }
  const undo = async () => {
    try {
      await builderApi.markNotUploaded(undoing.id)
      toast(`${undoing.batchCode} marked as not uploaded.`)
      load()
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setUndoing(null)
    }
  }
  // Release: one refused saree out of its catalogue, on its own. The rest of the file is not touched.
  const release = async () => {
    setReleaseBusy(true)
    try {
      await builderApi.release(releasing.batch.id, releasing.sku)
      toast(`${releasing.sku} released from ${releasing.batch.batchCode}. Its SKU is free again on ${releasing.batch.account.label}.`)
      load()
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setReleaseBusy(false)
      setReleasing(null)
    }
  }
  const filtersOn = Object.values(f).some(Boolean)

  // Retry: a new file with only the sarees QC refused. The server may ask first (a photo listing that may be
  // refused again, or a field the newer template asks for).
  const retry = async (b, body = {}) => {
    setRetrying(b.id)
    try {
      const { batch: nb } = await builderApi.retry(b.id, body)
      setRetryAsk(null)
      toast(nb.id === b.id ? `${nb.batchCode} made again. Upload it and mark it uploaded.` : `${nb.batchCode} made with the refused sarees. Upload it and mark it uploaded.`)
      setOpen(nb.id)
      load()
    } catch (err) {
      const d = err.response?.data
      if (d?.error?.code === 'LOOKALIKE') setRetryAsk({ batch: b, warnings: d.warnings })
      else if (d?.ask?.length) setRetryAsk({ batch: b, fields: d.ask, values: Object.fromEntries(d.ask.map((k) => [k, ''])) })
      else toast(apiError(err).message, 'error')
    } finally {
      setRetrying(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Upload History"
        subtitle="Every file made on New Catalogue, for every seller account: uploaded or not, waiting for QC, or live"
        actions={<Link to="/new-catalogue" className="btn-primary"><Plus className="h-4 w-4" /> New catalogue</Link>}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {STATUSES.map(({ status, icon: Icon, hint }) => (
          <button key={status} type="button" onClick={() => set({ status: f.status === status ? '' : status })}
            className={`card flex items-start gap-3 p-4 text-left transition hover:border-indigo-300 ${f.status === status ? 'border-indigo-400 ring-2 ring-indigo-100' : ''}`}>
            <Icon className="mt-0.5 h-5 w-5 text-slate-400" />
            <div>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums">{data ? data.counts[status] ?? 0 : '–'}</p>
              <p className="text-sm font-medium text-slate-700">{status}</p>
              <p className="text-xs text-slate-500">{hint}</p>
            </div>
          </button>
        ))}
      </div>

      <div className="card mb-4 grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
        <Select value={f.account} onChange={(v) => set({ account: v })} options={accounts.map((a) => ({ value: a.id, label: `${a.label} (${a.marketplace})` }))} placeholder="All seller accounts" isClearable />
        <Select value={f.status} onChange={(v) => set({ status: v })} options={STATUSES.map((s) => s.status)} placeholder="Any status" isClearable />
        <div className="flex gap-2">
          <SearchInput className="flex-1" value={f.q} onChange={(q) => set({ q })} placeholder="SKU, NC- code or reference" />
          {filtersOn && <button className="btn-ghost px-2" title="Clear filters" onClick={() => set({ account: '', status: '', q: '' })}><RotateCcw className="h-4 w-4" /></button>}
        </div>
      </div>

      {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="card overflow-hidden">
        {!data ? (
          <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-slate-100" />)}</div>
        ) : data.batches.length === 0 ? (
          <EmptyState
            icon={HistoryIcon}
            title={filtersOn ? 'No files match' : 'No files yet'}
            message={filtersOn ? 'Try another account, status or search.' : 'Files you make on New Catalogue appear here, one per seller account. Upload each on the seller panel, then mark it uploaded here.'}
            action={!filtersOn && <Link to="/new-catalogue" className="btn-secondary"><Plus className="h-4 w-4" /> New catalogue</Link>}
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.batches.map((b) => {
              const live = b.rows.filter((r) => r.live).length
              const refused = b.rows.filter((r) => r.rejected !== null && r.rejected !== undefined && !r.live).length
              const expanded = open === b.id
              return (
                <li key={b.id} className="px-4 py-3">
                  <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
                    <button type="button" className="flex min-w-0 flex-1 items-start gap-2 text-left" onClick={() => setOpen(expanded ? null : b.id)} aria-expanded={expanded}>
                      {expanded ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />}
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-800">
                          {b.batchCode} <MarketplaceTag marketplace={b.marketplace} short /> {b.account.label}
                          <span className="font-normal text-slate-500">· {b.category?.name}</span>
                          <Badge status={b.uploadStatus} />
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {b.rows.length} saree{b.rows.length === 1 ? '' : 's'}{live ? `, ${live} live` : ''}{refused ? `, ${refused} refused` : ''} · made {when(b.createdAt)}
                          {b.uploadedAt && ` · uploaded ${when(b.uploadedAt)}`}
                          {b.requestId && ` · ${b.requestId}`}
                        </p>
                      </div>
                    </button>
                    <div className="flex flex-wrap gap-2 pl-6 lg:pl-0">
                      <a className="btn-secondary px-2.5 py-1.5" href={builderApi.batchFileUrl(b.id)} onClick={() => setTimeout(load, 1500)}><Download className="h-4 w-4" /> File</a>
                      {!b.uploadedAt && live < b.rows.length && (
                        <button className="btn-primary px-2.5 py-1.5" onClick={() => setUploading(b)}><UploadCloud className="h-4 w-4" /> Upload</button>
                      )}
                      {b.uploadedAt && live < b.rows.length && (
                        <button className="btn-secondary px-2.5 py-1.5" onClick={() => setQc(b)} title="Read the result file the seller panel gives after QC"><FileCheck2 className="h-4 w-4" /> QC result</button>
                      )}
                      {refused > 0 && (
                        <button className="btn-primary px-2.5 py-1.5" onClick={() => retry(b)} disabled={retrying !== null} title="A new file with only the refused sarees (fix them first)">
                          {retrying === b.id ? <Spinner className="h-4 w-4 text-white" /> : <RefreshCw className="h-4 w-4" />} Retry {refused}
                        </button>
                      )}
                      {b.uploadedAt && (
                        <button className="btn-secondary px-2.5 py-1.5" onClick={() => setLiving(b)}><CheckCircle2 className="h-4 w-4" /> Live</button>
                      )}
                    </div>
                  </div>

                  {expanded && (
                    <div className="mt-3 grid gap-4 pl-6 md:grid-cols-2">
                      <div>
                        <p className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">Sarees</p>
                        <ul className="space-y-1 text-sm">
                          {b.rows.map((r) => {
                            const isRefused = r.rejected !== null && r.rejected !== undefined && !r.live
                            return (
                              <li key={r.sku}>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="truncate text-slate-700">{r.sku}</span>
                                  <span className="flex shrink-0 items-center gap-1.5">
                                    {isRefused && <button className="btn-ghost px-1.5 py-0.5 text-xs" onClick={() => setFixing({ batch: b, sku: r.sku })}><Pencil className="h-3.5 w-3.5" /> Fix</button>}
                                    {isRefused && b.rows.length > 1 && (
                                      <button className="btn-ghost px-1.5 py-0.5 text-xs" onClick={() => setReleasing({ batch: b, sku: r.sku })} title="Take only this saree out of the catalogue, to fix and list it later"><LogOut className="h-3.5 w-3.5" /> Release</button>
                                    )}
                                    <Badge status={r.live ? 'Live' : isRefused ? 'Rejected' : b.uploadedAt ? 'Waiting for QC' : 'Not uploaded'}>{isRefused ? 'Refused' : undefined}</Badge>
                                  </span>
                                </div>
                                {isRefused && <p className="mt-0.5 text-xs text-rose-700">{r.rejected || 'No reason given in the result file.'}</p>}
                              </li>
                            )
                          })}
                        </ul>
                        <div className="mt-3 flex flex-wrap gap-2 text-xs">
                          {b.uploadStatus !== 'Not uploaded' && (
                            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setUploading(b)}>Edit reference</button>
                          )}
                          {b.uploadedAt && live === 0 && refused === 0 && (
                            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setUndoing(b)}>Not uploaded after all</button>
                          )}
                          {!b.uploadedAt && (
                            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setLiving(b)}>Some are live already</button>
                          )}
                          {!b.uploadedAt && (
                            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setQc(b)}>I have its QC result</button>
                          )}
                          <Link className="btn-ghost px-2 py-1 text-xs" to="/new-catalogue">Remake or leave out on New Catalogue</Link>
                        </div>
                      </div>
                      <div>
                        <p className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">History</p>
                        <ol className="space-y-1.5 border-l border-slate-200 pl-3 text-sm">
                          {[...b.events].reverse().map((e, i) => (
                            <li key={`${e.at}-${i}`}>
                              <span className="text-slate-800">{EVENT_LABELS[e.type] || e.type}</span>
                              {e.text && <span className="text-slate-500">: {e.text}</span>}
                              <span className="block text-xs text-slate-400">{when(e.at)}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {data && data.total > data.limit && (
          <div className="flex justify-end border-t border-slate-200 px-4 py-2 text-sm text-slate-600">
            <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
          </div>
        )}
      </div>

      <MarkUploadedModal batch={uploading} onClose={() => setUploading(null)} onSaved={load} />
      <MarkLiveModal batch={living} onClose={() => setLiving(null)} onSaved={load} />
      <QcResultModal batch={qc} onClose={() => setQc(null)} onSaved={load} />
      <FixRowModal batch={fixing?.batch} sku={fixing?.sku} onClose={() => setFixing(null)} onSaved={load} />
      <Modal open={Boolean(retryAsk)} onClose={() => setRetryAsk(null)} title={`Retry ${retryAsk?.batch.batchCode}`}
        footer={<>
          <button className="btn-ghost" onClick={() => setRetryAsk(null)}>Cancel</button>
          {retryAsk?.warnings && <button className="btn-primary" disabled={retrying !== null} onClick={() => retry(retryAsk.batch, { acceptWarnings: true })}>Make it anyway</button>}
          {retryAsk?.fields && <button className="btn-primary" disabled={retrying !== null || retryAsk.fields.some((k) => !retryAsk.values[k].trim())} onClick={() => retry(retryAsk.batch, { fill: retryAsk.values })}>Retry</button>}
        </>}>
        {retryAsk?.warnings && (
          <div className="text-sm text-slate-700">
            <p className="mb-2">These photo listings may be refused as the same product again. Change their main photo with <b>Fix</b> first, or make the file anyway.</p>
            <ul className="list-disc space-y-1 pl-5 text-xs">{retryAsk.warnings.map((w) => <li key={w.sku}>{w.message}</li>)}</ul>
          </div>
        )}
        {retryAsk?.fields && (
          <div className="space-y-3 text-sm text-slate-700">
            <p>The {retryAsk.batch.marketplace} template now asks for this, and these sarees don't have it yet. Type it once for all of them:</p>
            {retryAsk.fields.map((k) => (
              <label key={k} className="block"><span className="label">{k}</span>
                <input className="input" inputMode="decimal" autoFocus value={retryAsk.values[k]} onChange={(e) => setRetryAsk((x) => ({ ...x, values: { ...x.values, [k]: e.target.value } }))} /></label>
            ))}
          </div>
        )}
      </Modal>
      <ConfirmDialog open={Boolean(releasing)} onClose={() => setReleasing(null)} onConfirm={release} loading={releaseBusy} title={`Release ${releasing?.sku}?`} confirmLabel="Release"
        message={`${releasing?.sku} leaves ${releasing?.batch.batchCode} on its own; the other sarees stay as they are. Its SKU is freed on ${releasing?.batch.account.label} and it stays in Products, so you can fix it and save it again in a new catalogue.`} />
      <ConfirmDialog open={Boolean(undoing)} onClose={() => setUndoing(null)} onConfirm={undo} title="Mark as not uploaded?" confirmLabel="Mark not uploaded"
        message={`Use this if ${undoing?.batchCode} never reached ${undoing?.account.label}. Its sarees go back to "not uploaded" and its reference is cleared.`} />
    </>
  )
}
