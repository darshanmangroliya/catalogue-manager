import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ScanSearch, ShieldCheck, ShieldAlert, ShieldQuestion, UploadCloud, Undo2, Info, Check } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Select from '../components/ui/Select.jsx'
import Badge from '../components/ui/Badge.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import ProductThumb from '../components/ui/ProductThumb.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import Modal from '../components/ui/Modal.jsx'
import { runChecks, DUP } from '../utils/duplicateCheck.js'
import { sleep } from '../utils/format.js'

export default function DuplicateDetection() {
  const { catalogues, accounts, productById, dupOverrides, setOverride } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [catId, setCatId] = useState(params.get('cat') || 'CAT-2001')
  const [accIds, setAccIds] = useState(accounts.filter((a) => a.status === 'active').map((a) => a.id))
  const [phase, setPhase] = useState('idle') // idle | running | done
  const [progress, setProgress] = useState(0)
  const [review, setReview] = useState(null)

  const catalogue = catalogues.find((c) => c.id === catId)
  const product = catalogue && productById(catalogue.productId)
  const chosen = accounts.filter((a) => accIds.includes(a.id))

  const rows = useMemo(
    () => (catalogue ? runChecks({ catalogues: [catalogue], products: [product], accounts: chosen, overrides: dupOverrides }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalogue, product, accIds, dupOverrides],
  )

  const run = async () => {
    if (!chosen.length) return toast('Select at least one seller account.', 'warning')
    setPhase('running')
    for (let i = 1; i <= chosen.length; i++) {
      setProgress(i)
      await sleep(350)
    }
    setPhase('done')
    const blocked = rows.filter((r) => r.action === 'Block').length
    toast(`${chosen.length} accounts checked · ${blocked} blocked`, blocked ? 'warning' : 'success', 'Duplicate check finished')
  }

  const summary = {
    [DUP.EXISTS]: rows.filter((r) => r.status === DUP.EXISTS).length,
    [DUP.NEW]: rows.filter((r) => r.status === DUP.NEW).length,
    [DUP.POSSIBLE]: rows.filter((r) => r.status === DUP.POSSIBLE).length,
  }
  const allowed = rows.filter((r) => r.action === 'Allow')

  return (
    <>
      <PageHeader title="Duplicate Detection" subtitle="Checks each seller account on its own before anything is uploaded" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[340px_1fr]">
        <div className="space-y-4">
          <div className="card p-4">
            <label className="label">Catalogue</label>
            <Select
              value={catId}
              onChange={(v) => { setCatId(v); setPhase('idle') }}
              isSearchable
              placeholder="Search catalogue or SKU…"
              options={catalogues.filter((c) => productById(c.productId)).map((c) => {
                const p = productById(c.productId)
                return { value: c.id, label: `${c.id} · ${p.name} (${p.sku})` }
              })}
            />
            {product && (
              <div className="mt-3 flex items-center gap-3 rounded-lg bg-slate-50 p-3">
                <ProductThumb product={product} />
                <div className="min-w-0 text-sm">
                  <p className="truncate font-medium text-slate-900">{product.name}</p>
                  <p className="font-mono text-xs text-slate-500">SKU {product.sku}</p>
                </div>
              </div>
            )}
          </div>
          <div className="card p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="label mb-0">Seller accounts</span>
              <button className="text-xs font-medium text-indigo-600 hover:underline" onClick={() => setAccIds(accounts.filter((a) => a.status === 'active').map((a) => a.id))}>All active</button>
            </div>
            <div className="space-y-1.5">
              {accounts.map((a) => (
                <label key={a.id} className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-sm ${a.status === 'inactive' ? 'cursor-not-allowed border-slate-100 opacity-50' : 'cursor-pointer border-slate-200 hover:bg-slate-50'}`}>
                  <input
                    type="checkbox"
                    className="rounded border-slate-300"
                    disabled={a.status === 'inactive'}
                    checked={accIds.includes(a.id)}
                    onChange={() => { setPhase('idle'); setAccIds((s) => (s.includes(a.id) ? s.filter((x) => x !== a.id) : [...s, a.id])) }}
                  />
                  <MarketplaceTag marketplace={a.marketplace} short />
                  <span className="flex-1">{a.label}</span>
                  {a.status === 'inactive' && <span className="text-xs">inactive</span>}
                </label>
              ))}
            </div>
            <button className="btn-primary mt-4 w-full" onClick={run} disabled={phase === 'running'}>
              {phase === 'running' ? <Spinner className="h-4 w-4 text-white" /> : <ScanSearch className="h-4 w-4" />}
              {phase === 'running' ? `Checking ${progress}/${chosen.length}…` : 'Run duplicate check'}
            </button>
          </div>
          <div className="card p-4 text-sm text-slate-600">
            <p className="mb-2 flex items-center gap-2 font-medium text-slate-800"><Info className="h-4 w-4" /> How the check works</p>
            <ul className="list-disc space-y-1 pl-5 text-xs">
              <li>Each account is checked on its own. Being live in Flipkart Account 1 never blocks Flipkart Account 2.</li>
              <li><b>Already Exists</b>: same internal SKU, seller SKU or marketplace listing ID found in that account.</li>
              <li><b>Possible Duplicate</b>: similar image hash or title. This is a warning only. You decide.</li>
              <li>A similar name alone never counts as a duplicate.</li>
            </ul>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            {[
              [DUP.EXISTS, ShieldAlert, 'text-red-600 bg-red-50'],
              [DUP.NEW, ShieldCheck, 'text-green-600 bg-green-50'],
              [DUP.POSSIBLE, ShieldQuestion, 'text-amber-600 bg-amber-50'],
            ].map(([k, Icon, cls]) => (
              <div key={k} className="card flex items-center gap-3 p-4">
                <div className={`rounded-lg p-2 ${cls}`}><Icon className="h-5 w-5" /></div>
                <div>
                  <p className="text-xl font-semibold text-slate-900">{phase === 'done' ? summary[k] : '–'}</p>
                  <p className="text-xs text-slate-500">{k}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="font-semibold text-slate-900">Account-wise results</h2>
              {phase === 'done' && (
                <button
                  className="btn-primary"
                  disabled={!allowed.length}
                  onClick={() => navigate('/bulk-upload', { state: { selected: [catId], accounts: allowed.map((r) => r.account.id) } })}
                >
                  <UploadCloud className="h-4 w-4" /> Upload to {allowed.length} allowed
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px]">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">Seller account</th>
                    <th className="th">Status</th>
                    <th className="th">Matched by</th>
                    <th className="th">Action</th>
                    <th className="th text-right">Verify</th>
                  </tr>
                </thead>
                <tbody>
                  {phase === 'idle' && (
                    <tr><td colSpan={5} className="px-4 py-14 text-center text-sm text-slate-500">Choose a catalogue and accounts, then run the check.</td></tr>
                  )}
                  {phase !== 'idle' &&
                    rows.map((r, i) => {
                      const pending = phase === 'running' && i >= progress
                      return (
                        <tr key={r.key} className="border-t border-slate-100">
                          <td className="td">
                            <div className="flex items-center gap-2"><MarketplaceTag marketplace={r.account.marketplace} short /><span className="font-medium text-slate-800">{r.account.label}</span></div>
                            <p className="mt-0.5 text-xs text-slate-500">{r.account.storeName}</p>
                          </td>
                          {pending ? (
                            <td className="td" colSpan={4}><span className="flex items-center gap-2 text-slate-400"><Spinner className="h-4 w-4 text-slate-400" /> Checking…</span></td>
                          ) : (
                            <>
                              <td className="td"><Badge status={r.status} />{r.manual && <p className="mt-1 text-[11px] text-slate-500">manual</p>}</td>
                              <td className="td">
                                <p className="text-slate-700">{r.matchedBy}</p>
                                <p className="text-xs text-slate-500">{r.detail}</p>
                              </td>
                              <td className="td"><Badge status={r.action}>{r.action === 'Block' ? 'Block upload' : r.action === 'Allow' ? 'Allow upload' : 'Needs review'}</Badge></td>
                              <td className="td text-right">
                                {r.manual ? (
                                  <button className="btn-ghost text-xs" onClick={() => setOverride(r.key, null)}><Undo2 className="h-3.5 w-3.5" /> Undo</button>
                                ) : r.status === DUP.POSSIBLE ? (
                                  <button className="btn-secondary text-xs" onClick={() => setReview(r)}>Review match</button>
                                ) : (
                                  <span className="text-xs text-slate-400">—</span>
                                )}
                              </td>
                            </>
                          )}
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={!!review}
        onClose={() => setReview(null)}
        title="Review possible duplicate"
        subtitle={review?.account.label}
        size="lg"
        footer={
          <>
            <button className="btn-danger" onClick={() => { setOverride(review.key, 'duplicate'); setReview(null); toast('Marked as duplicate. Upload blocked for this account.', 'warning') }}>It is the same product</button>
            <button className="btn-primary" onClick={() => { setOverride(review.key, 'new'); setReview(null); toast('Marked as a different product. Upload allowed.') }}><Check className="h-4 w-4" /> Different product, allow</button>
          </>
        }
      >
        {review && (
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              ['Your catalogue', review.product.name, review.product.sku, review.product],
              ['Already in ' + review.account.label, review.detail.match(/"(.+)"/)?.[1], review.detail.match(/SKU ([^)]+)/)?.[1], { hex: review.product.hex }],
            ].map(([title, name, sku, p]) => (
              <div key={title} className="rounded-xl border border-slate-200 p-3">
                <p className="mb-2 text-xs font-semibold text-slate-500 uppercase">{title}</p>
                <div className="[&>div]:!h-40 [&>div]:!w-full"><ProductThumb product={p} size="xl" /></div>
                <p className="mt-2 text-sm font-medium text-slate-900">{name}</p>
                <p className="font-mono text-xs text-slate-500">SKU {sku}</p>
              </div>
            ))}
            <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 sm:col-span-2">
              <b>{review.score}% similar</b> · {review.matchedBy}. The SKUs are different, so this is not blocked automatically.
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
