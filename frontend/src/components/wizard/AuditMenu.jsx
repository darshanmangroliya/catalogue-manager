import { useEffect, useRef, useState } from 'react'
import { ChevronDown, FileSearch } from 'lucide-react'
import MarketplaceTag from '../ui/MarketplaceTag.jsx'

/**
 * One "Audit a live listing" button in the page header that opens a small menu: Meesho or Flipkart.
 * Keeps the header to two buttons instead of a wrapping row. onPick(market).
 */
export default function AuditMenu({ onPick }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  const pick = (m) => { setOpen(false); onPick(m) }
  return (
    <div className="relative" ref={ref}>
      <button type="button" className="btn-secondary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        <FileSearch className="h-4 w-4" /> Audit a live listing <ChevronDown className="h-4 w-4 text-slate-400" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-1.5 w-72 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-[0_12px_32px_-12px_rgb(38_25_44/0.35)]">
          {['Meesho', 'Flipkart'].map((m) => (
            <button key={m} type="button" role="menuitem" aria-label={`Audit a live ${m} listing`} onClick={() => pick(m)}
              className="flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-slate-50 focus:bg-slate-50 focus:outline-none">
              <MarketplaceTag marketplace={m} />
              <span className="text-sm text-slate-600">Why a live {m} saree sells little, and what to fix</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
