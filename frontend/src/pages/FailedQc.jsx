import { useCallback, useRef, useState } from 'react'
import { FileWarning } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader.jsx'
import AccountsNotice from '../components/AccountsNotice.jsx'
import FailedFile from '../components/qc/FailedFile.jsx'

let nextId = 1

// Failed QC: drop the result files of any account. Each file becomes its own card, tied to its own account.
export default function FailedQc() {
  const [files, setFiles] = useState([])
  const [over, setOver] = useState(false)
  const input = useRef(null)
  const add = (list) => {
    const picked = [...list].map((file) => ({ id: nextId++, file }))
    if (picked.length) setFiles((x) => [...picked, ...x])
  }
  const remove = useCallback((id) => setFiles((x) => x.filter((f) => f.id !== id)), [])

  return (
    <>
      <PageHeader title="Failed QC" subtitle="See why Flipkart or Meesho refused your sarees, correct them, and get a new file for the same seller account" />
      <AccountsNotice />
      <div
        className={`mb-5 rounded-lg border border-dashed p-6 text-center ${over ? 'border-indigo-400 bg-indigo-50' : 'border-slate-300 bg-white'}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files) }}
      >
        <FileWarning className="mx-auto h-7 w-7 text-slate-400" />
        <p className="mt-2 font-medium text-slate-800">Add the failed QC files</p>
        <p className="mx-auto mt-1 max-w-[60ch] text-sm text-slate-500">Download each file from Seller Hub or the Supplier Panel after QC. You can add files of several accounts together: each one is checked on its own.</p>
        <input ref={input} type="file" multiple accept=".xlsx,.xls" className="hidden" aria-label="Failed QC files" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
        <button type="button" className="btn-primary mt-3" onClick={() => input.current?.click()}>Choose files</button>
      </div>
      <div className="space-y-5">
        {files.map((f) => <FailedFile key={f.id} file={f.file} onRemove={() => remove(f.id)} />)}
      </div>
    </>
  )
}
