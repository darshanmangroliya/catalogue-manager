import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MoreHorizontal } from 'lucide-react'

/**
 * A button that opens a short list of actions, for the ones used less often than the row's main button.
 *   items: [{ label, icon, onClick, danger, disabled, hint }], empty entries (false, null) are skipped.
 * The list is drawn over the page, so a table that scrolls never cuts it off.
 */
export default function Menu({ label, items, children, className = 'btn-icon' }) {
  const [at, setAt] = useState(null)
  const button = useRef(null)
  const list = useRef(null)
  const shown = items.filter(Boolean)

  const open = () => {
    const r = button.current.getBoundingClientRect()
    const up = r.bottom + shown.length * 40 + 16 > window.innerHeight && r.top > window.innerHeight / 2
    setAt({ right: Math.max(8, window.innerWidth - r.right), ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) })
  }
  const close = (back = true) => { setAt(null); if (back) button.current?.focus() }

  useEffect(() => {
    if (!at) return
    list.current?.querySelector('button:not([disabled])')?.focus()
    const away = (e) => { if (!list.current?.contains(e.target) && !button.current?.contains(e.target)) setAt(null) }
    const gone = () => setAt(null)
    document.addEventListener('mousedown', away)
    window.addEventListener('scroll', gone, true)
    window.addEventListener('resize', gone)
    return () => {
      document.removeEventListener('mousedown', away)
      window.removeEventListener('scroll', gone, true)
      window.removeEventListener('resize', gone)
    }
  }, [at])

  const onKey = (e) => {
    const all = [...list.current.querySelectorAll('button:not([disabled])')]
    const i = all.indexOf(document.activeElement)
    if (e.key === 'Escape') { e.stopPropagation(); close() }
    else if (e.key === 'Tab') setAt(null)
    else if (e.key === 'ArrowDown') { e.preventDefault(); all[(i + 1) % all.length]?.focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); all.at(i - 1)?.focus() }
  }

  return (
    <>
      <button ref={button} type="button" className={className} aria-haspopup="menu" aria-expanded={Boolean(at)} aria-label={label} onClick={() => (at ? close(false) : open())}>
        {children || <MoreHorizontal className="h-5 w-5" />}
      </button>
      {at && createPortal(
        <div ref={list} role="menu" aria-label={label} onKeyDown={onKey} style={at} className="fixed z-[70] min-w-52 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          {shown.map(({ label: text, icon: Icon, onClick, danger, disabled, hint }) => (
            <button key={text} type="button" role="menuitem" disabled={disabled} title={hint} onClick={() => { close(); onClick() }}
              className={`flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm font-medium outline-none disabled:cursor-not-allowed disabled:opacity-50 ${danger ? 'text-red-700 hover:bg-red-50 focus:bg-red-50' : 'text-slate-700 hover:bg-slate-100 focus:bg-slate-100'}`}>
              {Icon && <Icon className="h-4 w-4 shrink-0" />} {text}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  )
}
