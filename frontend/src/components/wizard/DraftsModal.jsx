import { FolderOpen, RotateCcw, Trash2 } from 'lucide-react'
import Modal from '../ui/Modal.jsx'
import MarketplaceTag from '../ui/MarketplaceTag.jsx'
import Spinner from '../ui/Spinner.jsx'
import { STEPS } from '../../utils/wizard.js'
import { TypeTag } from './parts.jsx'

/**
 * Drafts saved with "Save as draft": open one to carry on where it was left, or delete it.
 *   drafts: [{ id, name, summary, updatedAt }] | null while loading; currentId: the draft open now.
 *   onStartOver: empties the wizard for a new catalogue (null when there is nothing to empty).
 */
export default function DraftsModal({ open, onClose, drafts, currentId, onOpen, onDelete, busyId, onStartOver }) {
  return (
    <Modal open={open} onClose={onClose} size="lg" title="Saved drafts"
      subtitle="Drafts are kept in the database, so they open on any computer signed in to this app. Nothing is sent to Meesho or Flipkart until you make the file."
      footer={<>
        {onStartOver && <button type="button" className="btn-ghost mr-auto" onClick={onStartOver}><RotateCcw className="h-4 w-4" /> Start a new blank catalogue</button>}
        <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
      </>}>
      {drafts === null ? (
        <div className="flex justify-center py-8"><Spinner className="h-5 w-5" /></div>
      ) : drafts.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">No drafts yet. Press <b>Save as draft</b> at the bottom of the page to keep a catalogue for later.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {drafts.map((d) => (
            <li key={d.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-slate-900">{d.name}{d.id === currentId && <span className="ml-2 text-xs font-medium text-indigo-700">Open now</span>}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  {d.summary.platforms.map((m) => (
                    <span key={m} className="inline-flex items-center gap-1"><MarketplaceTag marketplace={m} />{d.summary.types?.[m] && <TypeTag type={d.summary.types[m]} />}</span>
                  ))}
                  <span>{d.summary.sarees} saree{d.summary.sarees === 1 ? '' : 's'}</span>
                  <span>· at step {d.summary.step + 1}, {STEPS[d.summary.step]?.title}</span>
                  <span>· saved {new Date(d.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn-primary px-3 py-1.5" disabled={busyId !== null} onClick={() => onOpen(d)}>
                  {busyId === d.id ? <Spinner className="h-4 w-4 text-white" /> : <FolderOpen className="h-4 w-4" />} Open
                </button>
                <button type="button" className="btn-ghost px-2 text-red-600 hover:bg-red-50" disabled={busyId !== null} onClick={() => onDelete(d)} aria-label={`Delete draft ${d.name}`}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
