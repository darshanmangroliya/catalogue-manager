import { useRef, useState } from 'react'
import { ImagePlus, Replace, X } from 'lucide-react'
import Spinner from '../components/ui/Spinner.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { apiError } from '../api/client.js'
import { builderApi } from '../api/templates.js'
import { MAX_PHOTOS, ROLES } from './fields.js'

const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_MB = 10

/**
 * The saree photos, each with what it shows. They upload to the same Cloudinary account (and get the same links) as
 * photos added on New Catalogue, so a photo is stored once however often it is used.
 */
export default function PhotoPicker({ photos, onChange, disabled }) {
  const toast = useToast()
  const add = useRef(null)
  const swap = useRef(null)
  const [replacing, setReplacing] = useState(null)
  const [busy, setBusy] = useState(false)

  const upload = async (files, at) => {
    const all = [...files]
    const ok = all.filter((f) => TYPES.includes(f.type) && f.size <= MAX_MB * 1024 * 1024)
    if (ok.length < all.length) toast(`Only JPG, PNG or WEBP photos up to ${MAX_MB} MB can be added.`, 'error', 'Photo not added')
    const list = ok.slice(0, at === null ? MAX_PHOTOS - photos.length : 1)
    if (list.length < ok.length) toast(`Up to ${MAX_PHOTOS} photos. The rest were not added.`, 'info')
    if (!list.length) return
    setBusy(true)
    try {
      const urls = (await builderApi.uploadImages(list)).map((x) => x.url)
      const fresh = urls.filter((u, i) => urls.indexOf(u) === i && !photos.some((p) => p.url === u))
      if (fresh.length < urls.length) toast('That photo is already here.', 'info')
      if (at !== null) { if (fresh.length) onChange(photos.map((p, i) => (i === at ? { ...p, url: fresh[0] } : p))) }
      // The first photos are usually front, then back; the rest are for you to name.
      else onChange([...photos, ...fresh.map((url, i) => ({ url, role: photos.length + i === 0 ? 'front' : 'other' }))])
    } catch (err) {
      toast(apiError(err).message, 'error', 'Photo not added')
    } finally {
      setBusy(false)
    }
  }
  const pick = (at) => (e) => { const files = [...e.target.files]; e.target.value = ''; upload(files, at) }

  return (
    <div className="flex flex-wrap gap-3">
      {photos.map((p, i) => (
        <figure key={p.url} className="w-36">
          <div className="relative h-48 overflow-hidden rounded-md border border-slate-200 bg-slate-50">
            <img src={p.url} alt={ROLES.find(([r]) => r === p.role)?.[1]} className="h-full w-full object-cover" />
            <button type="button" className="absolute top-1 right-1 rounded-full bg-white/90 p-1 text-slate-600 shadow hover:text-red-600" disabled={disabled || busy} onClick={() => onChange(photos.filter((_, j) => j !== i))} aria-label={`Remove photo ${i + 1}`}><X className="h-3.5 w-3.5" /></button>
            <button type="button" className="absolute top-1 left-1 rounded-full bg-white/90 p-1 text-slate-600 shadow hover:text-indigo-600" disabled={disabled || busy} onClick={() => { setReplacing(i); swap.current.click() }} aria-label={`Replace photo ${i + 1}`} title="Replace"><Replace className="h-3.5 w-3.5" /></button>
          </div>
          <select className="input mt-1.5 py-1.5" value={p.role} disabled={disabled} aria-label={`Photo ${i + 1} shows`} onChange={(e) => onChange(photos.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))}>
            {ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </figure>
      ))}
      <input ref={add} type="file" multiple accept={TYPES.join()} className="hidden" aria-label="Choose photos" onChange={pick(null)} />
      <input ref={swap} type="file" accept={TYPES.join()} className="hidden" aria-label="Choose a replacement photo" onChange={pick(replacing)} />
      {photos.length < MAX_PHOTOS && (
        <button type="button" disabled={disabled || busy} onClick={() => add.current.click()}
          className="flex h-48 w-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 text-sm font-medium text-slate-600 hover:border-indigo-500 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!disabled && !busy) upload(e.dataTransfer.files, null) }}>
          {busy ? <Spinner /> : <ImagePlus className="h-6 w-6" />}
          {busy ? 'Uploading…' : photos.length ? 'Add more' : 'Add photos'}
        </button>
      )}
    </div>
  )
}
