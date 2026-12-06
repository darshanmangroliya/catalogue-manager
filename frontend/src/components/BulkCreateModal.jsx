import { useRef, useState } from 'react'
import { Download, FileSpreadsheet, CheckCircle2, XCircle, Info } from 'lucide-react'
import Modal from './ui/Modal.jsx'
import Spinner from './ui/Spinner.jsx'
import { cataloguesApi } from '../api/catalogues.js'
import { apiError } from '../api/client.js'
import { useToast } from '../context/ToastContext.jsx'

// Bulk catalogue creation: download the template, fill it in Excel, save as CSV, check it, then create.
export default function BulkCreateModal({ open, onClose, onCreated }) {
  const toast = useToast()
  const fileRef = useRef(null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(null) // 'check' | 'create'
  const [error, setError] = useState(null)

  const reset = () => {
    setFile(null)
    setPreview(null)
    setError(null)
  }
  const close = () => {
    if (busy) return
    reset()
    onClose()
  }

  const run = async (dryRun, f = file) => {
    setBusy(dryRun ? 'check' : 'create')
    setError(null)
    try {
      const res = await cataloguesApi.bulkCreate(f, dryRun)
      if (dryRun) setPreview(res)
      else {
        toast(`${res.created} catalogue(s) created as drafts.${res.invalid ? ` ${res.invalid} row(s) skipped.` : ''}`, res.created ? 'success' : 'warning')
        onCreated?.(res)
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

  const choose = (f) => {
    if (!f) return
    setFile(f)
    run(true, f)
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Bulk create catalogues"
      subtitle="Add many sarees at once from a CSV file. Each valid row becomes a Draft catalogue."
      size="xl"
      footer={
        <>
          <button className="btn-secondary" onClick={close} disabled={!!busy}>Cancel</button>
          <button className="btn-primary" disabled={!preview?.valid || !!busy} onClick={() => run(false)}>
            {busy === 'create' && <Spinner className="h-4 w-4 text-white" />}
            Create {preview?.valid || ''} catalogue{preview?.valid === 1 ? '' : 's'}
          </button>
        </>
      }
    >
      <ol className="mb-4 grid gap-3 text-sm sm:grid-cols-3">
        <li className="rounded-lg border border-slate-200 p-3">
          <p className="font-medium text-slate-800">1. Get the template</p>
          <p className="mt-0.5 text-xs text-slate-500">One example row. Columns named "Flipkart: …" or "Meesho: …" become marketplace attributes.</p>
          <a className="btn-secondary mt-2 w-full" href={cataloguesApi.templateUrl} download>
            <Download className="h-4 w-4" /> Download template
          </a>
        </li>
        <li className="rounded-lg border border-slate-200 p-3">
          <p className="font-medium text-slate-800">2. Fill it in Excel</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Only Product Name and Internal SKU are required. Save with File → Save As → <b>CSV UTF-8</b>. Up to 500 rows.
          </p>
        </li>
        <li className="rounded-lg border border-slate-200 p-3">
          <p className="font-medium text-slate-800">3. Check and create</p>
          <p className="mt-0.5 text-xs text-slate-500">Rows are checked first. Nothing is saved until you press Create.</p>
          <button className="btn-secondary mt-2 w-full" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            {busy === 'check' ? <Spinner className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />} {file ? 'Choose another file' : 'Choose CSV file'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              choose(e.target.files[0])
              e.target.value = ''
            }}
          />
        </li>
      </ol>

      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {preview && (
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
            <span className="font-medium text-slate-800">{file?.name}</span>
            <span className="text-green-700">{preview.valid} ready to create</span>
            {preview.invalid > 0 && <span className="text-red-700">{preview.invalid} with problems (will be skipped)</span>}
          </div>
          {preview.ignoredColumns.length > 0 && (
            <p className="mb-2 flex items-center gap-1.5 text-xs text-amber-700">
              <Info className="h-3.5 w-3.5" /> Columns not recognised and ignored: {preview.ignoredColumns.join(', ')}
            </p>
          )}
          <div className="max-h-80 overflow-auto rounded-lg border border-slate-200">
            <table className="w-full">
              <thead className="sticky top-0 bg-slate-50">
                <tr><th className="th w-16">Row</th><th className="th">Product</th><th className="th">SKU</th><th className="th">Result</th></tr>
              </thead>
              <tbody>
                {preview.rows.map((r) => (
                  <tr key={r.row} className="border-t border-slate-100 align-top">
                    <td className="td text-slate-500">{r.row}</td>
                    <td className="td max-w-xs truncate">{r.name || <span className="text-slate-400">—</span>}</td>
                    <td className="td font-mono text-xs">{r.sku || '—'}</td>
                    <td className="td">
                      {r.ok ? (
                        <span className="flex items-center gap-1 text-green-700"><CheckCircle2 className="h-4 w-4" /> OK</span>
                      ) : (
                        <ul className="space-y-0.5 text-xs text-red-700">
                          {Object.entries(r.errors).map(([k, m]) => (
                            <li key={k} className="flex gap-1"><XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> <span><b>{k}</b>: {m}</span></li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  )
}
