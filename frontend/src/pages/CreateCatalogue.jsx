import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ImagePlus, ChevronLeft, ChevronRight, Trash2, Star, Save, CheckCircle2, AlertCircle, Info } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Select from '../components/ui/Select.jsx'
import ProductThumb from '../components/ui/ProductThumb.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import Badge from '../components/ui/Badge.jsx'
import { discountPct, formatINR, sleep } from '../utils/format.js'

const FABRICS = ['Silk', 'Cotton', 'Cotton Silk', 'Tussar Silk', 'Georgette', 'Chiffon', 'Organza', 'Linen', 'Crepe', 'Net', 'Art Silk']
const PATTERNS = ['Woven Zari', 'Brocade', 'Butta', 'Bandhej', 'Floral Print', 'Striped', 'Embroidered', 'Ikat', 'Ombre', 'Hand Painted', 'Checks', 'Peacock Motif', 'Solid']
const MAX_IMAGES = 8
const MAX_MB = 5

const empty = {
  name: '', sku: '', category: 'Sarees', fabric: '', colour: '', hex: '#9333ea', pattern: '', length: '5.5',
  blouseType: 'Unstitched', blouseLength: '0.8', blouseNote: '', description: '', price: '', mrp: '', hsn: '', gst: '5',
  weight: '', l: '', w: '', h: '',
  fk: { brand: '', occasion: 'Wedding', type: '', idealFor: 'Women' },
  ms: { netQty: '1', occasion: 'Festive', ornamentation: '', border: '' },
}

function fromProduct(p) {
  const blouseType = p.blouseIncluded ? 'Unstitched' : 'Not included'
  return {
    ...empty, ...p, length: String(p.length), price: String(p.price), mrp: String(p.mrp), gst: String(p.gst),
    weight: String(p.weight), l: String(p.dims.l), w: String(p.dims.w), h: String(p.dims.h),
    blouseType, blouseNote: p.blouse, fk: { ...empty.fk, brand: 'Generic' }, ms: empty.ms,
  }
}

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
  const { catalogueById, productById, products, saveCatalogue } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const fileRef = useRef(null)

  const catalogue = id ? catalogueById(id) : null
  const existing = catalogue ? productById(catalogue.productId) : null

  const [form, setForm] = useState(() => (existing ? fromProduct(existing) : empty))
  const [images, setImages] = useState(() =>
    existing ? Array.from({ length: existing.images }, (_, i) => ({ id: 'old' + i, name: `image-${i + 1}.jpg`, placeholder: true })) : [],
  )
  const [errors, setErrors] = useState({})
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(null) // 'Draft' | 'Ready'
  const [mpTab, setMpTab] = useState('fk')
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [dragOver, setDragOver] = useState(false)

  useEffect(() => () => images.forEach((i) => i.url && URL.revokeObjectURL(i.url)), []) // eslint-disable-line

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))
  const setMpVal = (mp, k) => (v) => setForm((f) => ({ ...f, [mp]: { ...f[mp], [k]: v } }))
  const setMp = (mp, k) => (e) => setForm((f) => ({ ...f, [mp]: { ...f[mp], [k]: e.target.value } }))

  const validate = (status) => {
    const e = {}
    const req = (k, msg) => { if (!String(form[k]).trim()) e[k] = msg }
    req('name', 'Product name is required')
    if (form.name && form.name.length < 10) e.name = 'Use at least 10 characters so buyers can find it'
    req('sku', 'Internal SKU is required')
    if (form.sku && !/^[A-Z0-9-]+$/.test(form.sku)) e.sku = 'Use capital letters, numbers and dashes only'
    const clash = products.find((p) => p.sku === form.sku && p.id !== existing?.id)
    if (clash) e.sku = `SKU already used by ${clash.id} (${clash.name})`
    if (status === 'Ready') {
      req('fabric', 'Select a fabric')
      req('colour', 'Colour is required')
      req('pattern', 'Select a pattern')
      if (!(Number(form.length) >= 4 && Number(form.length) <= 9)) e.length = 'Length should be between 4 and 9 m'
      if (form.description.trim().length < 30) e.description = 'Write at least 30 characters'
      if (!(Number(form.price) > 0)) e.price = 'Enter a selling price'
      if (!(Number(form.mrp) > 0)) e.mrp = 'Enter the MRP'
      if (Number(form.price) > Number(form.mrp)) e.price = 'Selling price cannot be more than MRP'
      if (!/^\d{4,8}$/.test(form.hsn)) e.hsn = 'HSN must be 4 to 8 digits'
      if (!(Number(form.weight) > 0)) e.weight = 'Enter the packed weight'
      if (!(Number(form.l) > 0 && Number(form.w) > 0 && Number(form.h) > 0)) e.dims = 'Enter all three package dimensions'
      if (images.length < 3) e.images = 'Add at least 3 images (marketplaces usually ask for 3 or more)'
      if (!form.fk.brand) e.fkBrand = 'Flipkart needs a brand (use "Generic" if unbranded)'
    }
    return e
  }

  const liveErrors = touched ? errors : {}

  const addFiles = (files) => {
    const next = []
    const problems = []
    for (const file of files) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) problems.push(`${file.name}: only JPG, PNG or WEBP`)
      else if (file.size > MAX_MB * 1024 * 1024) problems.push(`${file.name}: larger than ${MAX_MB} MB`)
      else next.push({ id: Math.random().toString(36).slice(2), name: file.name, url: URL.createObjectURL(file), size: file.size })
    }
    setImages((imgs) => {
      const room = MAX_IMAGES - imgs.length
      if (next.length > room) problems.push(`Only ${MAX_IMAGES} images allowed. ${next.length - room} skipped.`)
      return [...imgs, ...next.slice(0, Math.max(0, room))]
    })
    if (problems.length) toast(problems.join(' · '), 'error', 'Some images were not added')
  }

  const move = (idx, dir) =>
    setImages((imgs) => {
      const a = [...imgs]
      const j = idx + dir
      if (j < 0 || j >= a.length) return a
      ;[a[idx], a[j]] = [a[j], a[idx]]
      return a
    })

  const submit = async (status) => {
    setTouched(true)
    const e = validate(status)
    setErrors(e)
    if (Object.keys(e).length) {
      toast(`Fix ${Object.keys(e).length} field(s) before saving.`, 'error', 'Check the form')
      return
    }
    setSaving(status)
    await sleep(900)
    const product = {
      ...(existing ? { id: existing.id } : {}),
      name: form.name, sku: form.sku, fabric: form.fabric, colour: form.colour, hex: form.hex, pattern: form.pattern,
      length: Number(form.length), blouseIncluded: form.blouseType !== 'Not included',
      blouse: form.blouseType === 'Not included' ? 'Without blouse piece' : form.blouseNote || `${form.blouseType}, ${form.blouseLength} m`,
      description: form.description, price: Number(form.price), mrp: Number(form.mrp), hsn: form.hsn, gst: Number(form.gst),
      weight: Number(form.weight), dims: { l: Number(form.l), w: Number(form.w), h: Number(form.h) }, images: images.length,
    }
    const cid = saveCatalogue({ catalogueId: catalogue?.id, product, status })
    setSaving(null)
    toast(status === 'Draft' ? `Draft ${cid} saved.` : `${cid} saved and ready to upload.`, 'success')
    navigate('/catalogues')
  }

  const completeness = useMemo(() => {
    const checks = [
      ['Name & SKU', form.name && form.sku],
      ['Saree details', form.fabric && form.colour && form.pattern && form.length],
      ['Description', form.description.length >= 30],
      ['Price & tax', form.price && form.mrp && form.hsn],
      ['Shipping', form.weight && form.l && form.w && form.h],
      ['3+ images', images.length >= 3],
    ]
    return { checks, pct: Math.round((checks.filter((c) => c[1]).length / checks.length) * 100) }
  }, [form, images])

  const err = (k) => liveErrors[k] && <p className="mt-1 text-xs text-red-600">{liveErrors[k]}</p>
  const cls = (k) => `input ${liveErrors[k] ? 'input-error' : ''}`

  return (
    <>
      <PageHeader
        title={existing ? `Edit catalogue ${catalogue.id}` : 'Create new catalogue'}
        subtitle="Fill this once. You choose which Flipkart and Meesho accounts get it in Bulk Upload."
        actions={existing && <Badge status={catalogue.status} />}
      />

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
                <input className={`${cls('sku')} font-mono uppercase`} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })} placeholder="SR-KNJ-SLK-013" />
                {err('sku') || <p className="mt-1 text-xs text-slate-400">Used for duplicate checks in every account</p>}
              </div>
              <div>
                <label className="label">Category</label>
                <Select value={form.category} onChange={setVal('category')} options={['Sarees']} />
              </div>
              <div>
                <label className="label">Saree fabric *</label>
                <Select value={form.fabric} onChange={setVal('fabric')} options={FABRICS} placeholder="Select fabric" isSearchable error={!!liveErrors.fabric} />
                {err('fabric')}
              </div>
              <div>
                <label className="label">Colour *</label>
                <div className="flex gap-2">
                  <input type="color" className="h-[38px] w-12 cursor-pointer rounded-lg border border-slate-300 p-1" value={form.hex} onChange={set('hex')} />
                  <input className={cls('colour')} value={form.colour} onChange={set('colour')} placeholder="e.g. Maroon" />
                </div>
                {err('colour')}
              </div>
              <div>
                <label className="label">Pattern *</label>
                <Select value={form.pattern} onChange={setVal('pattern')} options={PATTERNS} placeholder="Select pattern" isSearchable error={!!liveErrors.pattern} />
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
                    <input className="input" value={form.blouseNote} onChange={set('blouseNote')} placeholder="e.g. contrast gold border" />
                  </div>
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="label">Product description *</label>
                <textarea rows={4} className={cls('description')} value={form.description} onChange={set('description')} placeholder="Fabric feel, work, occasion, wash care…" />
                <div className="flex justify-between">{err('description') || <span />}<span className="mt-1 text-xs text-slate-400">{form.description.length} characters</span></div>
              </div>
            </div>
          </Section>

          <Section title="Pricing and tax">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="label">Selling price (₹) *</label>
                <input type="number" className={cls('price')} value={form.price} onChange={set('price')} />
                {err('price')}
              </div>
              <div>
                <label className="label">MRP (₹) *</label>
                <input type="number" className={cls('mrp')} value={form.mrp} onChange={set('mrp')} />
                {err('mrp') || (form.price && form.mrp && Number(form.price) <= Number(form.mrp) && (
                  <p className="mt-1 text-xs text-green-600">{discountPct(form.price, form.mrp)}% discount</p>
                ))}
              </div>
              <div>
                <label className="label">HSN code *</label>
                <input className={cls('hsn')} value={form.hsn} onChange={set('hsn')} placeholder="5007" />
                {err('hsn') || <p className="mt-1 text-xs text-slate-400">Silk 5007 · Cotton 5208 · Synthetic 5407</p>}
              </div>
              <div>
                <label className="label">GST %</label>
                <Select value={form.gst} onChange={setVal('gst')} options={['0', '5', '12', '18'].map((g) => ({ value: g, label: `${g}%` }))} />
              </div>
            </div>
          </Section>

          <Section title="Shipping">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <label className="label">Packed weight (g) *</label>
                <input type="number" className={cls('weight')} value={form.weight} onChange={set('weight')} />
                {err('weight')}
              </div>
              {[['l', 'Length (cm)'], ['w', 'Width (cm)'], ['h', 'Height (cm)']].map(([k, l]) => (
                <div key={k}>
                  <label className="label">{l} *</label>
                  <input type="number" className={cls('dims')} value={form[k]} onChange={set(k)} />
                </div>
              ))}
              <div className="col-span-2 sm:col-span-4 -mt-2">{err('dims')}</div>
            </div>
          </Section>

          <Section title="Product images" subtitle={`JPG, PNG or WEBP · up to ${MAX_MB} MB each · max ${MAX_IMAGES}. The first image is the main image.`}>
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles([...e.dataTransfer.files]) }}
              onClick={() => fileRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition ${
                dragOver ? 'border-indigo-500 bg-indigo-50' : liveErrors.images ? 'border-red-300 bg-red-50/40' : 'border-slate-300 hover:border-indigo-400 hover:bg-slate-50'
              }`}
            >
              <ImagePlus className="h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700">Drag images here or click to choose</p>
              <p className="text-xs text-slate-500">{images.length}/{MAX_IMAGES} added</p>
              <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { addFiles([...e.target.files]); e.target.value = '' }} />
            </div>
            {err('images')}
            {images.length > 0 && (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {images.map((img, i) => (
                  <div key={img.id} className="group relative overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <div className="aspect-[3/4]">
                      {img.url ? <img src={img.url} alt="" className="h-full w-full object-cover" /> : (
                        <div className="h-full w-full [&>div]:!h-full [&>div]:!w-full [&>div]:!rounded-none"><ProductThumb product={existing || form} size="xl" /></div>
                      )}
                    </div>
                    {i === 0 && <span className="absolute top-2 left-2 flex items-center gap-1 rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white"><Star className="h-3 w-3" /> MAIN</span>}
                    <div className="flex items-center justify-between border-t border-slate-100 px-1.5 py-1">
                      <button type="button" className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} title="Move left"><ChevronLeft className="h-4 w-4" /></button>
                      <span className="truncate px-1 text-[11px] text-slate-500">{i + 1}</span>
                      <button type="button" className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30" disabled={i === images.length - 1} onClick={() => move(i, 1)} title="Move right"><ChevronRight className="h-4 w-4" /></button>
                      <button type="button" className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => setImages((a) => a.filter((x) => x.id !== img.id))} title="Delete"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
              <Info className="h-3.5 w-3.5" /> In the real app, images are resized, compressed and fingerprinted (image hash) on your computer with Sharp.
            </p>
          </Section>

          <Section title="Marketplace-specific attributes" subtitle="Extra fields that only one marketplace asks for">
            <div className="mb-4 inline-flex rounded-lg border border-slate-200 p-1">
              {[['fk', 'Flipkart'], ['ms', 'Meesho']].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setMpTab(k)} className={`rounded-md px-3 py-1.5 text-sm font-medium ${mpTab === k ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>{l}</button>
              ))}
            </div>
            {mpTab === 'fk' ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="label">Brand *</label>
                  <input className={cls('fkBrand')} value={form.fk.brand} onChange={setMp('fk', 'brand')} placeholder="Generic" />
                  {err('fkBrand')}
                </div>
                <div><label className="label">Occasion</label><Select value={form.fk.occasion} onChange={setMpVal('fk', 'occasion')} options={['Wedding', 'Festive', 'Party', 'Casual', 'Formal']} /></div>
                <div><label className="label">Saree type</label><input className="input" value={form.fk.type} onChange={setMp('fk', 'type')} placeholder="Kanjivaram, Banarasi…" /></div>
                <div><label className="label">Ideal for</label><Select value={form.fk.idealFor} onChange={setMpVal('fk', 'idealFor')} options={['Women', 'Girls']} /></div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div><label className="label">Net quantity</label><input type="number" className="input" value={form.ms.netQty} onChange={setMp('ms', 'netQty')} /></div>
                <div><label className="label">Occasion</label><Select value={form.ms.occasion} onChange={setMpVal('ms', 'occasion')} options={['Festive', 'Wedding', 'Party', 'Daily', 'Traditional']} /></div>
                <div><label className="label">Ornamentation</label><input className="input" value={form.ms.ornamentation} onChange={setMp('ms', 'ornamentation')} placeholder="Zari, Sequins…" /></div>
                <div><label className="label">Border</label><input className="input" value={form.ms.border} onChange={setMp('ms', 'border')} placeholder="Woven, Lace…" /></div>
              </div>
            )}
          </Section>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <div className="card overflow-hidden">
            <div className="aspect-[4/3] [&>div]:!h-full [&>div]:!w-full [&>div]:!rounded-none [&>img]:!h-full [&>img]:!w-full [&>img]:!rounded-none">
              <ProductThumb product={form} size="xl" src={images[0]?.url} />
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
            <button className="btn-primary w-full" disabled={!!saving} onClick={() => submit('Ready')}>
              {saving === 'Ready' ? <Spinner className="h-4 w-4 text-white" /> : <CheckCircle2 className="h-4 w-4" />} Save as Ready
            </button>
            <button className="btn-secondary w-full" disabled={!!saving} onClick={() => submit('Draft')}>
              {saving === 'Draft' ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />} Save draft
            </button>
            <button className="btn-ghost w-full text-red-600 hover:bg-red-50" onClick={() => setConfirmDiscard(true)}>Discard changes</button>
            <p className="pt-1 text-xs text-slate-500">A draft needs only a name and SKU. “Ready” checks every field.</p>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title="Discard changes?"
        message="Anything you typed on this page will be lost."
        confirmLabel="Discard"
        danger
        onConfirm={() => navigate('/catalogues')}
      />
    </>
  )
}
