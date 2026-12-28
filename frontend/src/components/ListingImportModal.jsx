import { useRef, useState } from 'react'
import { Download, FileSpreadsheet, CheckCircle2, XCircle, Info, AlertTriangle, Link2 } from 'lucide-react'
import Modal from './ui/Modal.jsx'
import Spinner from './ui/Spinner.jsx'
import Badge from './ui/Badge.jsx'
import { listingsApi } from '../api/listings.js'
import { apiError } from '../api/client.js'
import { useToast } from '../context/ToastContext.jsx'

const ACTION = {
  new: <span className="text-green-700">New</span>,
  updated: <span className="text-indigo-700">Update</span>,
  unchanged: <span className="text-slate-500">No change</span>,
}

// Import one seller account's existing listings: the seller panel's own file (CSV, or Excel for Meesho) or our template.
export default function ListingImportModal({ open, account, onClose, onImported }) {
  const toast = useToast()
  const fileRef = useRef(null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(null) // 'check' | 'import'
  const [error, setError] = useState(null)

  const reset = () => { setFile(null); setPreview(null); setError(null) }
  const close = () => { if (busy) return; reset(); onClose() }

  const run = async (dryRun, f = file) => {
    if (busy) return
    setBusy(dryRun ? 'check' : 'import')
    setError(null)
    try {
      const res = await listingsApi.importCsv(account.id, f, dryRun)
      if (dryRun) setPreview(res)
      else {
        toast(`${account.label}: ${res.new} added, ${res.updated} updated${res.linked ? `, ${res.linked} linked to catalogues` : ''}${res.errors ? `, ${res.errors} skipped` : ''}.`, res.errors ? 'warning' : 'success', 'Listings imported')
        onImported?.(res)
        reset()
        onClose()
      }
    } catch (err) {
      setError(apiError(err).message)
      setPreview(null)
    } finally {
      setBusy(null)
    }
  }

  const isMeesho = account?.marketplace === 'Meesho'
  const importable = preview ? preview.new + preview.updated + preview.unchanged : 0

  return (
    <Modal
      open={open}
      onClose={close}
      title={`Import existing listings · ${account?.label || ''}`}
      subtitle="Tell the app what is already listed in this account, so duplicate checks can find it."
      size="xl"
      footer={
        <>
          <button className="btn-secondary" onClick={close} disabled={!!busy}>Cancel</button>
          <button className="btn-primary" disabled={!importable || !!busy} onClick={() => run(false)}>
            {busy === 'import' && <Spinner className="h-4 w-4 text-white" />}
            Import {importable || ''} listing{importable === 1 ? '' : 's'}
          </button>
        </>
      }
    >
      <ol className="mb-4 grid gap-3 text-sm sm:grid-cols-3">
        <li className="rounded-lg border border-slate-200 p-3">
          <p className="font-medium text-slate-800">1. Export from the seller panel</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {isMeesho ? 'Meesho Supplier Panel: Inventory → Bulk Stock Update → download the sheet.' : 'Flipkart: Seller Hub → Listings → download the listings file (CSV). It can be imported as it is.'} Or fill in our template.
          </p>
          <a className="btn-secondary mt-2 w-full" href={listingsApi.templateUrl} download>
            <Download className="h-4 w-4" /> Download template
          </a>
        </li>
        <li className="rounded-lg border border-slate-200 p-3">
          <p className="font-medium text-slate-800">{isMeesho ? '2. Leave the file as it is' : '2. Save as CSV'}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {isMeesho ? (
              <>Excel (.xlsx, .xls) and CSV both work. The Style ID is used as the SKU when there is no SKU ID column. Prices and stock numbers are not saved. Up to 5,000 rows.</>
            ) : (
              <>Needs a <b>Seller SKU</b> column. Listing ID, FSN / product ID, title and status are used when present. Excel: File → Save As → <b>CSV UTF-8</b>. Up to 5,000 rows.</>
            )}
          </p>
        </li>
        <li className="rounded-lg border border-slate-200 p-3">
          <p className="font-medium text-slate-800">3. Check and import</p>
          <p className="mt-0.5 text-xs text-slate-500">Nothing is saved until you press Import. Nothing is ever deleted.</p>
          <button className="btn-secondary mt-2 w-full" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            {busy === 'check' ? <Spinner className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />} {file ? 'Choose another file' : isMeesho ? 'Choose file' : 'Choose CSV file'}
          </button>
          <input ref={fileRef} type="file" accept={isMeesho ? '.xlsx,.xls,.csv' : '.csv,text/csv'} aria-label="Listings file" className="hidden" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) { setFile(f); run(true, f) } }} />
        </li>
      </ol>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {preview && (
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
            <span className="font-medium text-slate-800">{file?.name}</span>
            <span className="text-green-700">{preview.new} new</span>
            <span className="text-indigo-700">{preview.updated} to update</span>
            <span className="text-slate-500">{preview.unchanged} unchanged</span>
            {preview.linked > 0 && <span className="text-indigo-700">{preview.linked} linked to your catalogues by SKU</span>}
            {preview.reconciled > 0 && <span className="text-green-700">{preview.reconciled} uncertain uploads confirmed</span>}
            {preview.errors > 0 && <span className="text-red-700">{preview.errors} with problems (skipped)</span>}
          </div>
          {preview.ignoredColumns.length > 0 && (
            <p className="mb-2 flex items-center gap-1.5 text-xs text-slate-500"><Info className="h-3.5 w-3.5" /> Columns not used: {preview.ignoredColumns.join(', ')}</p>
          )}
          {preview.otherStore && (
            <p className="mb-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {preview.otherStore.count} Catalog ID{preview.otherStore.count === 1 ? '' : 's'} in this file already belong{preview.otherStore.count === 1 ? 's' : ''} to {preview.otherStore.label}. Check that you downloaded it from {account.label} before importing.
            </p>
          )}
          {preview.statusFromStock && (
            <p className="mb-2 flex items-start gap-1.5 text-xs text-slate-500">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> This sheet doesn't say which listings are paused or blocked, only what is in stock. Paused listings can show as Out of stock.
            </p>
          )}
          {preview.joinedRows > 0 && (
            <p className="mb-2 flex items-center gap-1.5 text-xs text-slate-500"><Info className="h-3.5 w-3.5" /> {preview.joinedRows} extra size rows were joined with their product.</p>
          )}
          {preview.otherSheets?.length > 0 && (
            <p className="mb-2 flex items-start gap-1.5 text-xs text-amber-700">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Only the sheet “{preview.sheet}” is read. Not read: {preview.otherSheets.join(', ')}.
            </p>
          )}
          {preview.notInFile.count > 0 && (
            <p className="mb-2 flex items-start gap-1.5 text-xs text-amber-700">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {preview.notInFile.count} listing(s) recorded for this account are not in this file (for example {preview.notInFile.sample.slice(0, 3).map((l) => l.sellerSku).join(', ')}). They are kept. Delete them on this page if they were removed from the seller panel.
            </p>
          )}
          <div className="max-h-80 overflow-auto rounded-lg border border-slate-200">
            <table className="w-full">
              <thead className="sticky top-0 bg-slate-50">
                <tr><th className="th w-16">Row</th><th className="th">Seller SKU</th><th className="th">{isMeesho ? 'Catalog ID' : 'Listing ID'}</th><th className="th">Title</th><th className="th">Result</th></tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, 500).map((r) => (
                  <tr key={r.row} className="border-t border-slate-100 align-top">
                    <td className="td text-slate-500">{r.row}</td>
                    <td className="td font-mono text-xs">{r.sellerSku || '—'}</td>
                    <td className="td font-mono text-xs">{r.listingId || '—'}</td>
                    <td className="td max-w-xs truncate">{r.title || <span className="text-slate-400">—</span>}</td>
                    <td className="td text-xs">
                      {r.error ? (
                        <span className="flex gap-1 text-red-700"><XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {r.error}</span>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-green-600" /> {ACTION[r.action]} {(r.panelStatus || r.status) && <Badge status={r.panelStatus || r.status} />}</span>
                          {r.linkedTo && <span className="flex items-center gap-1 text-indigo-700"><Link2 className="h-3 w-3" /> {r.linkedTo}</span>}
                          {r.warning && <span className="block text-amber-700">{r.warning}</span>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.rows.length > 500 && <p className="mt-1 text-xs text-slate-500">Showing the first 500 of {preview.rows.length} rows.</p>}
        </div>
      )}
    </Modal>
  )
}
