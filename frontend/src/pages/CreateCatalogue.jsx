import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ImagePlus, ChevronLeft, ChevronRight, Trash2, Star, Save, CheckCircle2, AlertCircle, Info, Plus, X, Copy, Layers } from 'lucide-react'
import { useToast } from '../context/ToastContext.jsx'
import { cataloguesApi } from '../api/catalogues.js'
import { apiError } from '../api/client.js'
import PageHeader from '../components/ui/PageHeader.jsx'
import Select from '../components/ui/Select.jsx'
import ProductThumb from '../components/ui/ProductThumb.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import Badge from '../components/ui/Badge.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import { discountPct, formatINR } from '../utils/format.js'
import {
  FABRICS, PATTERNS, MAX_IMAGES, MAX_MB, MIN_READY_IMAGES,
  emptyForm, formFromCatalogue, payloadFromForm, formErrorsFromApi, validateForm,
} from '../utils/catalogueForm.js'

const ACCEPT = ['image/jpeg', 'image/png', 'image/webp']
const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`)

function Section({ title, subtitle, children }) {
  return (
    <section className="card p-5">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

export default function CreateCatalogue() {
  const { id } = useParams()
  const toast = useToast()
  const navigate = useNavigate()
  const fileRef = useRef(null)

  const [catalogue, setCatalogue] = useState(null) // saved catalogue (edit mode)
  const [loadState, setLoadState] = useState(id ? 'loading' : 'ready') // loading | ready | missing | error
  const [form, setForm] = useState(emptyForm)
  // Edit mode: images saved on the server ({ id, url, thumbUrl, ... }) — changes apply at once.
  // New catalogue: files waiting to be uploaded when you save ({ id, file, src, name, size }).
  const [images, setImages] = useState([])
  const [imageBusy, setImageBusy] = useState(false)
  const [serverErrors, setServerErrors] = useState({}) // from the last save attempt
  const [checkStatus, setCheckStatus] = useState(null) // after a save attempt, errors update live as you type
  const touched = checkStatus !== null
  const [saving, setSaving] = useState(null) // 'Draft' | 'Ready' | 'Save'
  const [mpTab, setMpTab] = useState('flipkart')
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [dirty, setDirty] = useState(false)

  const isEdit = Boolean(id)
  const editableStatus = !catalogue || ['Draft', 'Ready'].includes(catalogue.status)

  useEffect(() => {
    if (!id) {
      setCatalogue(null)
      setForm(emptyForm)
      setImages([])
      setLoadState('ready')
      return
    }
    let cancelled = false
    setLoadState('loading')
    cataloguesApi
      .get(id)
      .then((c) => {
        if (cancelled) return
        setCatalogue(c)
        setForm(formFromCatalogue(c))
        setImages(c.images)
        setLoadState('ready')
        setCheckStatus(null)
        setServerErrors({})
        setDirty(false)
      })
      .catch((err) => !cancelled && setLoadState(err.response?.status === 404 ? 'missing' : 'error'))
    return () => {
      cancelled = true
    }
  }, [id])

  // Free the local previews of queued files.
  const queuedUrls = useRef([])
  useEffect(() => () => queuedUrls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  const update = (fn) => {
    setDirty(true)
    setServerErrors({})
    setForm(fn)
  }
  const set = (k) => (e) => update((f) => ({ ...f, [k]: e.target.value }))
  const setVal = (k) => (v) => update((f) => ({ ...f, [k]: v }))
  const setAttr = (mp, i, k) => (e) =>
    update((f) => ({ ...f, attrs: { ...f.attrs, [mp]: f.attrs[mp].map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)) } }))
  const addAttr = (mp) => update((f) => ({ ...f, attrs: { ...f.attrs, [mp]: [...f.attrs[mp], { key: '', value: '' }] } }))
  const removeAttr = (mp, i) => update((f) => ({ ...f, attrs: { ...f.attrs, [mp]: f.attrs[mp].filter((_, j) => j !== i) } }))

  const liveErrors = touched ? { ...serverErrors, ...validateForm(form, images.length, checkStatus) } : {}

  // ---- Images ------------------------------------------------------------------------------------------
  const checkFiles = (files) => {
    const ok = []
    const problems = []
    for (const file of files) {
      if (!ACCEPT.includes(file.type)) problems.push(`${file.name}: only JPG, PNG or WEBP`)
      else if (file.size > MAX_MB * 1024 * 1024) problems.push(`${file.name}: larger than ${MAX_MB} MB`)
      else ok.push(file)
    }
    const room = MAX_IMAGES - images.length
    if (ok.length > room) problems.push(`Only ${MAX_IMAGES} images allowed. ${ok.length - room} skipped.`)
    return { ok: ok.slice(0, Math.max(0, room)), problems }
  }

  const addFiles = async (files) => {
    const { ok, problems } = checkFiles(files)
    if (problems.length) toast(problems.join(' · '), 'error', 'Some images were not added')
    if (!ok.length) return
    if (!isEdit) {
      const queued = ok.map((file) => {
        const src = URL.createObjectURL(file)
        queuedUrls.current.push(src)
        return { id: Math.random().toString(36).slice(2), file, src, name: file.name, size: file.size }
      })
      setImages((imgs) => [...imgs, ...queued])
      setDirty(true)
      return
    }
    setImageBusy(true)
    try {
      const res = await cataloguesApi.uploadImages(id, ok)
      setImages(res.images)
      if (res.added) toast(`${res.added} image(s) added, resized and compressed.`)
      if (res.errors?.length) toast(res.errors.map((e) => e.message).join(' · '), 'error', 'Some images were not added')
    } catch (err) {
      toast(apiError(err).message, 'error', 'Upload failed')
    } finally {
      setImageBusy(false)
    }
  }

  const move = async (idx, dir) => {
    const j = idx + dir
    if (j < 0 || j >= images.length) return
    const next = [...images]
    ;[next[idx], next[j]] = [next[j], next[idx]]
    setImages(next)
    if (!isEdit) return
    try {
      setImages((await cataloguesApi.reorderImages(id, next.map((i) => i.id))).images)
    } catch (err) {
      setImages(images)
      toast(apiError(err).message, 'error')
    }
  }

  const removeImage = async (img) => {
    if (!isEdit) {
      setImages((a) => a.filter((x) => x.id !== img.id))
      return
    }
    setImageBusy(true)
    try {
      const res = await cataloguesApi.deleteImage(id, img.id)
      setImages(res.images)
      if (res.status) setCatalogue((c) => ({ ...c, status: res.status }))
      toast(res.note || 'Image deleted.', res.note ? 'warning' : 'success')
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setImageBusy(false)
    }
  }

  // ---- Save --------------------------------------------------------------------------------------------
  const showErrors = (e, status) => {
    setCheckStatus(status || 'Draft')
    const n = Object.keys(e).length
    toast(`Fix ${n} field(s) before saving.`, 'error', 'Check the form')
  }

  const submit = async (status) => {
    const target = status === 'Save' ? catalogue?.status : status
    const e = validateForm(form, images.length, target)
    if (Object.keys(e).length) return showErrors(e, target)

    setSaving(status)
    const payload = payloadFromForm(form)
    try {
      if (isEdit) {
        const res = await cataloguesApi.update(id, { ...payload, ...(editableStatus ? { status } : {}) })
        setCatalogue(res.catalogue)
        setDirty(false)
        if (res.note) toast(res.note, 'warning')
        toast(status === 'Ready' ? `${res.catalogue.catalogueCode} saved and ready to upload.` : `${res.catalogue.catalogueCode} saved.`)
        navigate('/catalogues')
        return
      }

      // New: save as a draft first, upload the images, then mark Ready if asked.
      const created = await cataloguesApi.create({ ...payload, status: 'Draft' })
      let imageProblems = []
      const files = images.map((i) => i.file)
      if (files.length) {
        const res = await cataloguesApi.uploadImages(created.id, files).catch((err) => ({ errors: [{ message: apiError(err).message }] }))
        imageProblems = res.errors || []
      }
      if (imageProblems.length) toast(imageProblems.map((p) => p.message).join(' · '), 'error', 'Some images were not saved')

      if (status === 'Ready') {
        try {
          await cataloguesApi.update(created.id, { status: 'Ready' })
        } catch (err) {
          setDirty(false)
          toast(`${apiError(err).message} It was saved as a draft; finish it here.`, 'warning', `${created.catalogueCode} saved as draft`)
          navigate(`/catalogues/${created.id}/edit`, { replace: true })
          return
        }
      }
      setDirty(false)
      toast(status === 'Ready' ? `${created.catalogueCode} saved and ready to upload.` : `Draft ${created.catalogueCode} saved.`)
      navigate(imageProblems.length ? `/catalogues/${created.id}/edit` : '/catalogues')
    } catch (err) {
      const { message, fields } = apiError(err)
      setCheckStatus(target || 'Draft')
      if (fields) setServerErrors(formErrorsFromApi(fields))
      toast(message, 'error', 'Not saved')
    } finally {
      setSaving(null)
    }
  }

  const duplicate = async () => {
    try {
      const copy = await cataloguesApi.duplicate(id)
      toast(`Copied to new draft ${copy.catalogueCode} with SKU ${copy.product.sku}.`)
      navigate(`/catalogues/${copy.id}/edit`)
    } catch (err) {
      toast(apiError(err).message, 'error')
    }
  }

  const completeness = useMemo(() => {
    const checks = [
      ['Name & SKU', form.name && form.sku],
      ['Saree details', form.fabric && form.colour && form.pattern && form.length],
      ['Description', form.description.trim().length >= 30],
      ['Price & tax', form.price && form.mrp && form.hsn && form.gst !== ''],
      ['Shipping', form.weight && form.l && form.w && form.h],
      [`${MIN_READY_IMAGES}+ images`, images.length >= MIN_READY_IMAGES],
    ]
    return { checks, pct: Math.round((checks.filter((c) => c[1]).length / checks.length) * 100) }
  }, [form, images])

  const err = (k) => liveErrors[k] && <p className="mt-1 text-xs text-red-600">{liveErrors[k]}</p>
  const cls = (k) => `input ${liveErrors[k] ? 'input-error' : ''}`
  const imgSrc = (img) => img.thumbUrl || img.src

  if (loadState === 'loading') {
    return <div className="flex justify-center py-24"><Spinner className="h-8 w-8 text-indigo-600" /></div>
  }
  if (loadState !== 'ready') {
    return (
      <div className="card">
        <EmptyState
          icon={Layers}
          title={loadState === 'missing' ? 'Catalogue not found' : 'Could not load this catalogue'}
          message={loadState === 'missing' ? 'It may have been deleted.' : 'Check that the backend is running, then reload the page.'}
          action={<Link to="/catalogues" className="btn-secondary">Back to catalogues</Link>}
        />
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title={isEdit ? `Edit catalogue ${catalogue.catalogueCode}` : 'Create new catalogue'}
        subtitle={
          isEdit
            ? `${catalogue.product.productCode} · fill this once; you choose which Flipkart and Meesho accounts get it when uploading.`
            : 'Fill this once. You choose which Flipkart and Meesho accounts get it when uploading.'
        }
        actions={
          isEdit && (
            <div className="flex items-center gap-2">
              <Badge status={catalogue.status} />
              <button className="btn-secondary" onClick={duplicate} title="Copy into a new draft with a -COPY SKU"><Copy className="h-4 w-4" /> Duplicate</button>
            </div>
          )
        }
      />

      {isEdit && !editableStatus && (
        <p className="mb-4 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800">
          <Info className="h-4 w-4 shrink-0" /> This catalogue is {catalogue.status}. You can still correct its details; its status is managed by the upload process.
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Section title="Basic details">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="label">Product name *</label>
                <input className={cls('name')} value={form.name} onChange={set('name')} placeholder="e.g. Kanjivaram Pure Silk Saree with Zari Border" maxLength={150} />
                <div className="flex justify-between">{err('name') || <span />}<span className="mt-1 text-xs text-slate-400">{form.name.length}/150</span></div>
              </div>
              <div>
                <label className="label">Internal SKU *</label>
                <input className={`${cls('sku')} font-mono uppercase`} value={form.sku} onChange={(e) => update((f) => ({ ...f, sku: e.target.value.toUpperCase() }))} placeholder="SR-KNJ-SLK-013" maxLength={50} />
                {err('sku') || <p className="mt-1 text-xs text-slate-400">Unique. Used for duplicate checks in every account</p>}
              </div>
              <div>
                <label className="label">Category</label>
                <Select value={form.category} onChange={setVal('category')} options={['Sarees']} />
              </div>
              <div>
                <label className="label">Saree fabric *</label>
                <Select value={form.fabric} onChange={setVal('fabric')} options={FABRICS.includes(form.fabric) || !form.fabric ? FABRICS : [form.fabric, ...FABRICS]} placeholder="Select fabric" isSearchable error={!!liveErrors.fabric} />
                {err('fabric')}
              </div>
              <div>
                <label className="label">Colour *</label>
                <div className="flex gap-2">
                  <input type="color" className="h-[38px] w-12 cursor-pointer rounded-lg border border-slate-300 p-1" value={form.hex} onChange={set('hex')} title="Colour swatch" />
                  <input className={cls('colour')} value={form.colour} onChange={set('colour')} placeholder="e.g. Maroon" maxLength={60} />
                </div>
                {err('colour') || err('hex')}
              </div>
              <div>
                <label className="label">Pattern *</label>
                <Select value={form.pattern} onChange={setVal('pattern')} options={PATTERNS.includes(form.pattern) || !form.pattern ? PATTERNS : [form.pattern, ...PATTERNS]} placeholder="Select pattern" isSearchable error={!!liveErrors.pattern} />
                {err('pattern')}
              </div>
              <div>
                <label className="label">Saree length (metres) *</label>
                <input type="number" step="0.1" className={cls('length')} value={form.length} onChange={set('length')} />
                {err('length')}
              </div>
              <div>
                <label className="label">Blouse piece</label>
                <Select value={form.blouseType} onChange={setVal('blouseType')} options={['Unstitched', 'Stitched', 'Not included']} />
              </div>
              {form.blouseType !== 'Not included' && (
                <div>
                  <label className="label">Blouse details</label>
                  <div className="flex gap-2">
                    <input type="number" step="0.1" className="input w-24" value={form.blouseLength} onChange={set('blouseLength')} title="Length (m)" />
                    <input className="input" value={form.blouseNote} onChange={set('blouseNote')} placeholder="e.g. contrast gold border" maxLength={200} />
                  </div>
                  {err('blouse')}
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="label">Product description *</label>
                <textarea rows={4} className={cls('description')} value={form.description} onChange={set('description')} placeholder="Fabric feel, work, occasion, wash care…" maxLength={5000} />
                <div className="flex justify-between">{err('description') || <span />}<span className="mt-1 text-xs text-slate-400">{form.description.length} characters</span></div>
              </div>
            </div>
          </Section>

          <Section title="Pricing and tax">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="label">Selling price (₹) *</label>
                <input type="number" min="0" className={cls('price')} value={form.price} onChange={set('price')} />
                {err('price')}
              </div>
              <div>
                <label className="label">MRP (₹) *</label>
                <input type="number" min="0" className={cls('mrp')} value={form.mrp} onChange={set('mrp')} />
                {err('mrp') || (form.price && form.mrp && Number(form.price) <= Number(form.mrp) && (
                  <p className="mt-1 text-xs text-green-600">{discountPct(form.price, form.mrp)}% discount</p>
                ))}
              </div>
              <div>
                <label className="label">HSN code *</label>
                <input className={cls('hsn')} value={form.hsn} onChange={set('hsn')} placeholder="5007" maxLength={8} />
                {err('hsn') || <p className="mt-1 text-xs text-slate-400">Silk 5007 · Cotton 5208 · Synthetic 5407</p>}
              </div>
              <div>
                <label className="label">GST %</label>
                <Select value={form.gst} onChange={setVal('gst')} options={['0', '5', '12', '18'].map((g) => ({ value: g, label: `${g}%` }))} placeholder="Select" error={!!liveErrors.gst} />
                {err('gst')}
              </div>
            </div>
          </Section>

          <Section title="Shipping">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <label className="label">Packed weight (g) *</label>
                <input type="number" min="0" className={cls('weight')} value={form.weight} onChange={set('weight')} />
                {err('weight')}
              </div>
              {[['l', 'Length (cm)'], ['w', 'Width (cm)'], ['h', 'Height (cm)']].map(([k, l]) => (
                <div key={k}>
                  <label className="label">{l} *</label>
                  <input type="number" min="0" className={cls('dims')} value={form[k]} onChange={set(k)} />
                </div>
              ))}
              <div className="col-span-2 -mt-2 sm:col-span-4">{err('dims')}</div>
            </div>
          </Section>

          <Section
            title="Product images"
            subtitle={`JPG, PNG or WEBP · at least 500 × 500 px · up to ${MAX_MB} MB each · max ${MAX_IMAGES}. The first image is the main image.`}
          >
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles([...e.dataTransfer.files]) }}
              onClick={() => !imageBusy && fileRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition ${
                dragOver ? 'border-indigo-500 bg-indigo-50' : liveErrors.images ? 'border-red-300 bg-red-50/40' : 'border-slate-300 hover:border-indigo-400 hover:bg-slate-50'
              }`}
            >
              {imageBusy ? <Spinner className="h-8 w-8 text-indigo-600" /> : <ImagePlus className="h-8 w-8 text-slate-400" />}
              <p className="mt-2 text-sm font-medium text-slate-700">{imageBusy ? 'Processing images…' : 'Drag images here or click to choose'}</p>
              <p className="text-xs text-slate-500">{images.length}/{MAX_IMAGES} added</p>
              <input ref={fileRef} type="file" multiple accept={ACCEPT.join(',')} className="hidden" onChange={(e) => { addFiles([...e.target.files]); e.target.value = '' }} />
            </div>
            {err('images')}
            {images.length > 0 && (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {images.map((img, i) => (
                  <div key={img.id} className="group relative overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <a className="block aspect-[3/4] bg-slate-50" href={img.url || img.src} target="_blank" rel="noreferrer" title="Open full size">
                      <img src={imgSrc(img)} alt={img.originalName || img.name || ''} className="h-full w-full object-cover" />
                    </a>
                    {i === 0 && <span className="absolute top-2 left-2 flex items-center gap-1 rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white"><Star className="h-3 w-3" /> MAIN</span>}
                    {!isEdit && <span className="absolute top-2 right-2 rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">Uploads on save</span>}
                    <p className="truncate px-2 pt-1 text-[11px] text-slate-500" title={img.originalName || img.name}>
                      {img.width ? `${img.width}×${img.height} · ${kb(img.size)}` : kb(img.size)}
                    </p>
                    <div className="flex items-center justify-between border-t border-slate-100 px-1.5 py-1">
                      <button type="button" className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30" disabled={i === 0 || imageBusy} onClick={() => move(i, -1)} title="Move left"><ChevronLeft className="h-4 w-4" /></button>
                      <span className="truncate px-1 text-[11px] text-slate-500">{i + 1}</span>
                      <button type="button" className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30" disabled={i === images.length - 1 || imageBusy} onClick={() => move(i, 1)} title="Move right"><ChevronRight className="h-4 w-4" /></button>
                      <button type="button" className="rounded p-1 text-red-500 hover:bg-red-50 disabled:opacity-30" disabled={imageBusy} onClick={() => removeImage(img)} title="Delete"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
              <Info className="h-3.5 w-3.5 shrink-0" /> Images are rotated upright, resized to fit 2000 px, compressed and fingerprinted on your computer with Sharp. Location data is removed.
            </p>
          </Section>

          <Section title="Marketplace-specific attributes" subtitle="Extra fields only one marketplace asks for. Add any field name; these are mapped to the official templates in the upload phase.">
            <div className="mb-4 inline-flex rounded-lg border border-slate-200 p-1">
              {[['flipkart', 'Flipkart'], ['meesho', 'Meesho']].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setMpTab(k)} className={`rounded-md px-3 py-1.5 text-sm font-medium ${mpTab === k ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>{l}</button>
              ))}
            </div>
            <div className="space-y-2">
              {form.attrs[mpTab].map((row, i) => (
                <div key={i} className="flex gap-2">
                  <input className="input w-2/5" value={row.key} onChange={setAttr(mpTab, i, 'key')} placeholder="Field name" maxLength={60} />
                  <input className="input" value={row.value} onChange={setAttr(mpTab, i, 'value')} placeholder="Value" maxLength={500} />
                  <button type="button" className="btn-ghost px-2" onClick={() => removeAttr(mpTab, i)} title="Remove field"><X className="h-4 w-4" /></button>
                </div>
              ))}
              <button type="button" className="btn-ghost text-indigo-700" onClick={() => addAttr(mpTab)}><Plus className="h-4 w-4" /> Add field</button>
            </div>
            <div className="mt-4">
              <label className="label">Internal notes</label>
              <textarea rows={2} className="input" value={form.notes} onChange={set('notes')} placeholder="Only you see this" maxLength={1000} />
            </div>
          </Section>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <div className="card overflow-hidden">
            <div className="aspect-[4/3] [&>div]:!h-full [&>div]:!w-full [&>div]:!rounded-none [&>img]:!h-full [&>img]:!w-full [&>img]:!rounded-none">
              <ProductThumb product={form} size="xl" src={images[0] && imgSrc(images[0])} />
            </div>
            <div className="p-4">
              <p className="line-clamp-2 font-medium text-slate-900">{form.name || 'Product name'}</p>
              <p className="font-mono text-xs text-slate-500">{form.sku || 'SKU'}</p>
              <p className="mt-2">
                <span className="text-lg font-semibold">{formatINR(form.price)}</span>{' '}
                {form.mrp && <span className="text-sm text-slate-400 line-through">{formatINR(form.mrp)}</span>}
              </p>
            </div>
          </div>
          <div className="card p-4">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-medium text-slate-700">Ready to upload</span>
              <span className="font-semibold text-indigo-600">{completeness.pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-indigo-600 transition-all" style={{ width: `${completeness.pct}%` }} /></div>
            <ul className="mt-3 space-y-1.5">
              {completeness.checks.map(([label, ok]) => (
                <li key={label} className={`flex items-center gap-2 text-sm ${ok ? 'text-green-700' : 'text-slate-500'}`}>
                  {ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4 text-slate-300" />} {label}
                </li>
              ))}
            </ul>
          </div>
          <div className="card space-y-2 p-4">
            {editableStatus ? (
              <>
                <button className="btn-primary w-full" disabled={!!saving || imageBusy} onClick={() => submit('Ready')}>
                  {saving === 'Ready' ? <Spinner className="h-4 w-4 text-white" /> : <CheckCircle2 className="h-4 w-4" />} Save as Ready
                </button>
                <button className="btn-secondary w-full" disabled={!!saving || imageBusy} onClick={() => submit('Draft')}>
                  {saving === 'Draft' ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />} Save draft
                </button>
              </>
            ) : (
              <button className="btn-primary w-full" disabled={!!saving || imageBusy} onClick={() => submit('Save')}>
                {saving === 'Save' ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Save changes
              </button>
            )}
            <button className="btn-ghost w-full text-red-600 hover:bg-red-50" onClick={() => (dirty ? setConfirmDiscard(true) : navigate('/catalogues'))}>
              {dirty ? 'Discard changes' : 'Back to catalogues'}
            </button>
            <p className="pt-1 text-xs text-slate-500">
              A draft needs only a name and SKU. “Ready” checks every field and needs {MIN_READY_IMAGES}+ images.
              {isEdit && ' Image changes are saved straight away.'}
            </p>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title="Discard changes?"
        message={isEdit ? 'Unsaved changes to the details will be lost. Image changes were already saved.' : 'Anything you typed on this page will be lost.'}
        confirmLabel="Discard"
        danger
        onConfirm={() => navigate('/catalogues')}
      />
    </>
  )
}
