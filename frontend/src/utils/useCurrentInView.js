import { useEffect, useRef } from 'react'

// For a row that scrolls sideways on a phone (tabs, steps): keeps its current item (aria-current) in view.
export default function useCurrentInView(current) {
  const ref = useRef(null)
  useEffect(() => {
    const row = ref.current
    const item = row?.querySelector('[aria-current]')
    if (!item) return
    const r = row.getBoundingClientRect()
    const i = item.getBoundingClientRect()
    row.scrollLeft += i.left + i.width / 2 - (r.left + r.width / 2)
  }, [current])
  return ref
}
