import { useId, useRef } from 'react'
import { X } from 'lucide-react'
import { useDialog } from './useDialog.js'

// A panel from the right for the details of one row, so the list behind keeps its place. Full width on a phone.
export default function Drawer({ open, onClose, title, subtitle, children, footer }) {
  const box = useRef(null)
  const id = useId()
  useDialog(open, onClose, box)

  if (!open) return null
  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-slate-950/30" onClick={onClose} />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className="absolute inset-y-0 right-0 flex w-full max-w-xl animate-drawer flex-col bg-white shadow-xl outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <h2 id={id} className="text-lg leading-7 font-semibold text-slate-900">{title}</h2>
            {subtitle && <div className="mt-1 text-sm text-slate-500">{subtitle}</div>}
          </div>
          <button type="button" onClick={onClose} className="btn-icon -mr-2" aria-label="Close the details"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex flex-wrap gap-2 border-t border-slate-200 px-4 py-3 sm:px-6">{footer}</div>}
      </div>
    </div>
  )
}
