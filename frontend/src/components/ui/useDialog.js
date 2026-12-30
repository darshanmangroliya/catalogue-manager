import { useEffect, useRef } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'
const stack = [] // open dialogs, the newest last: only that one answers the keyboard

/**
 * What every dialog and drawer does with the keyboard: Escape closes it, Tab stays inside it, focus moves into it when
 * it opens and goes back to where it was when it closes. The page behind it does not scroll.
 */
export function useDialog(open, onClose, box) {
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  useEffect(() => {
    if (!open) return
    const me = {}
    stack.push(me)
    const before = document.activeElement
    if (box.current && !box.current.contains(before)) box.current.focus()
    const scroll = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => {
      if (stack.at(-1) !== me) return
      if (e.key === 'Escape') close.current?.()
      if (e.key !== 'Tab' || !box.current) return
      const items = [...box.current.querySelectorAll(FOCUSABLE)]
      if (!items.length) return
      const active = document.activeElement
      const [first, last] = [items[0], items.at(-1)]
      // Dropdown lists open outside the dialog: leave them alone.
      if (active !== document.body && !box.current.contains(active)) return
      if (e.shiftKey && (active === first || active === box.current)) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      stack.splice(stack.indexOf(me), 1)
      document.body.style.overflow = scroll
      if (before?.isConnected) before.focus?.()
    }
  }, [open, box])
}
