import { useEffect, useState } from 'react'

// Sizes already measured, shared by every listing check on the page, so a photo is loaded only once.
const cache = new Map()

/**
 * Measures photos in the browser: { url: { width, height } } for the ones loaded so far. Photos that fail to load
 * are left out (the check then says nothing about their size).
 */
export default function useImageSizes(urls) {
  const key = [...new Set((urls || []).filter(Boolean))].join('\n')
  const [sizes, setSizes] = useState({})
  useEffect(() => {
    if (!key || typeof Image === 'undefined') return undefined
    let live = true
    const list = key.split('\n')
    const show = () => live && setSizes(Object.fromEntries(list.filter((u) => cache.get(u)).map((u) => [u, cache.get(u)])))
    show()
    for (const url of list) {
      if (cache.has(url)) continue
      cache.set(url, null)
      const img = new Image()
      img.onload = () => { cache.set(url, { width: img.naturalWidth, height: img.naturalHeight }); show() }
      img.onerror = () => cache.delete(url)
      img.src = url
    }
    return () => { live = false }
  }, [key])
  return sizes
}
