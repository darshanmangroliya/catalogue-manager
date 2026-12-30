import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Download, FileCheck2, Layers, LogOut, Pencil, Plus, RefreshCw, RotateCcw, Trash2, Undo2, UploadCloud } from 'lucide-react'
import Alert from '../components/ui/Alert.jsx'
import Badge from '../components/ui/Badge.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import Menu from '../components/ui/Menu.jsx'
import Modal from '../components/ui/Modal.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Pagination from '../components/ui/Pagination.jsx'
import ProductThumb from '../components/ui/ProductThumb.jsx'
import SearchInput from '../components/ui/SearchInput.jsx'
import Select from '../components/ui/Select.jsx'
import SkeletonRows from '../components/ui/SkeletonRows.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import CatalogueDetails from '../components/catalogues/CatalogueDetails.jsx'
import LeaveOutModal from '../components/catalogues/LeaveOutModal.jsx'
import { STATUSES, sarees, stateOf, when } from '../components/catalogues/status.js'
import { FixRowModal, MarkLiveModal, MarkUploadedModal, QcResultModal } from '../components/upload/UploadDialogs.jsx'
import { RemakePrompts } from '../components/wizard/BatchList.jsx'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { builderApi } from '../api/templates.js'
import { apiError } from '../api/client.js'

const LIMIT = 25
const startDownload = (href) => {
  const a = document.createElement('a')
  a.href = href
  document.body.appendChild(a)
  a.click()
  a.remove()
}

/**
 * Every catalogue file made on New Catalogue, one per seller account, with where it is: made, uploaded on the seller
 * panel, live. Neither marketplace lets an app upload new listings, so the upload itself is done on the panel.
 * The filters live in the address, so a link (the Dashboard's, or a bookmark) opens the list already filtered.
 */
export default function Catalogues() {
  const { accounts } = useApp()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const f = Object.fromEntries(['account', 'marketplace', 'status', 'q'].map((k) => [k, params.get(k) || '']))
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1)
  const { account, marketplace, status, q } = f

  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0) // up by one: load the list again
  const [selected, setSelected] = useState(() => new Map()) // id -> batch, so a selection survives paging
  const [openId, setOpenId] = useState(null)
  const [fresh, setFresh] = useState(null) // a file just made by Retry or Remake, which may be on another page
  const [dialog, setDialog] = useState(null) // { type, batch, sku? }
  const [busy, setBusy] = useState(false)
  const [retrying, setRetrying] = useState(null) // batch id while running
  const [retryAsk, setRetryAsk] = useState(null) // { batch, warnings?, fields?, values? }
  const [remaking, setRemaking] = useState(null)
  const [remakeAsk, setRemakeAsk] = useState(null) // { batch, id, fields, values }
  const [remakeWarn, setRemakeWarn] = useState(null) // { batch, id, warnings, body }

  const load = useCallback(() => setVersion((v) => v + 1), [])
  useEffect(() => {
    let current = true
    setLoading(true)
    const t = setTimeout(() => {
      builderApi.uploads({ account, marketplace, status, q, page, limit: LIMIT })
        .then((d) => { if (current) { setData(d); setError(null) } })
        .catch((err) => current && setError(apiError(err).message))
        .finally(() => current && setLoading(false))
    }, q ? 250 : 0)
    return () => { current = false; clearTimeout(t) }
  }, [account, marketplace, status, q, page, version])

  const set = (patch) => setParams((p) => {
    const n = new URLSearchParams(p)
    for (const [k, v] of Object.entries({ page: '', ...patch })) if (v) n.set(k, v); else n.delete(k)
    return n
  }, { replace: true })
  const filtersOn = Boolean(account || marketplace || status || q)
  const list = data?.batches || []
  const all = data ? Object.values(data.counts).reduce((n, x) => n + x, 0) : null

  // The last file of a page was deleted: go back to the last page that has any.
  useEffect(() => {
    if (data && !data.batches.length && data.total > 0 && page > 1) set({ page: String(Math.ceil(data.total / LIMIT)) })
  }, [data]) // eslint-disable-line react-hooks/exhaustive-deps

  const opened = openId && (list.find((b) => b.id === openId) || (fresh?.id === openId ? fresh : null))
  const ask = (type, batch, more) => setDialog({ type, batch, ...more })
  const of = (type) => (dialog?.type === type ? dialog.batch : null)
  const closeDialog = () => setDialog(null)

  // ---- Selection ----
  const allTicked = list.length > 0 && list.every((b) => selected.has(b.id))
  const tick = (batches, on) => setSelected((s) => {
    const n = new Map(s)
    for (const b of batches) if (on) n.set(b.id, b); else n.delete(b.id)
    return n
  })
  const chosen = [...selected.values()]

  // ---- Actions ----
  const run = async (work, title) => {
    setBusy(true)
    try {
      await work()
      load()
    } catch (err) {
      toast(apiError(err).message, 'error', title)
    } finally {
      setBusy(false)
      setDialog(null)
    }
  }
  const undo = () => run(async () => {
    await builderApi.markNotUploaded(dialog.batch.id)
    toast(`${dialog.batch.batchCode} marked as not uploaded.`)
  })
  // Release: one refused saree out of its catalogue, on its own. The rest of the file is not touched.
  const release = () => run(async () => {
    const { batch: b, sku } = dialog
    await builderApi.release(b.id, sku)
    toast(`${sku} released from ${b.batchCode}. Its SKU is free again on ${b.account.label}.`)
  })
  // One at a time, so one that can't be deleted doesn't stop the others and is named.
  const remove = () => run(async () => {
    const done = []
    const failed = []
    for (const b of dialog.batches) {
      try {
        await builderApi.removeBatch(b.id)
        done.push(b)
      } catch (err) {
        failed.push(`${b.batchCode}: ${apiError(err).message}`)
      }
    }
    tick(done, false)
    if (done.some((b) => b.id === openId)) setOpenId(null)
    if (done.length) toast(done.length === 1 ? `${done[0].batchCode} deleted. Its SKUs can be used again.` : `${done.length} catalogues deleted. Their SKUs can be used again.`)
    if (failed.length) toast(failed.join(' '), 'error', 'Not deleted')
  })

  const show = (b) => { setFresh(b); setOpenId(b.id) }
  // Retry: a new file with only the sarees QC refused. The server may ask first (a photo listing that may be
  // refused again, or a field the newer template asks for).
  const retry = async (b, body = {}) => {
    setRetrying(b.id)
    try {
      const { batch: nb } = await builderApi.retry(b.id, body)
      setRetryAsk(null)
      toast(nb.id === b.id ? `${nb.batchCode} made again. Upload it and mark it uploaded.` : `${nb.batchCode} made with the refused sarees. Upload it and mark it uploaded.`)
      show(nb)
      load()
    } catch (err) {
      const d = err.response?.data
      if (d?.error?.code === 'LOOKALIKE') setRetryAsk({ batch: b, warnings: d.warnings })
      else if (d?.ask?.length) setRetryAsk({ batch: b, fields: d.ask, values: Object.fromEntries(d.ask.map((k) => [k, ''])) })
      else toast(apiError(err).message, 'error')
    } finally {
      setRetrying(null)
    }
  }
  // Remake: the same file again from its saved sarees with the account's current template, e.g. after Flipkart says
  // "Feed is already present" and a new template is uploaded. The server may ask first, like Retry.
  const remake = async (b, body = {}) => {
    setRemaking(b.id)
    try {
      const nb = await builderApi.remakeBatch(b.id, body)
      setRemakeAsk(null)
      setRemakeWarn(null)
      toast(`${nb.batchCode} remade for ${nb.account.label}${nb.downloadName ? ` as ${nb.downloadName}` : ''}. Downloading…`)
      startDownload(builderApi.batchFileUrl(nb.id))
      load()
    } catch (err) {
      const d = err.response?.data
      if (d?.ask?.length) { setRemakeWarn(null); setRemakeAsk({ batch: b, id: b.id, fields: d.ask, values: Object.fromEntries(d.ask.map((k) => [k, ''])) }) }
      else if (d?.error?.code === 'LOOKALIKE') { setRemakeAsk(null); setRemakeWarn({ batch: b, id: b.id, warnings: d.warnings || [], body }) }
      else toast(apiError(err).message, 'error', 'Not remade')
    } finally {
      setRemaking(null)
    }
  }
  const remakeOpen = remakeAsk || remakeWarn

  // The one thing to do next with a file, as its button. Everything else is in the menu.
  const nextButton = (b) => {
    const s = stateOf(b)
    if (s.next === 'upload') return <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => ask('upload', b)}><UploadCloud className="h-4 w-4" /> Upload</button>
    if (s.next === 'qc') return <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => ask('qc', b)} title="Read the result file the seller panel gives after QC"><FileCheck2 className="h-4 w-4" /> QC result</button>
    if (s.next === 'retry') {
      return (
        <button type="button" className="btn-primary px-3 py-1.5" onClick={() => retry(b)} disabled={retrying !== null} title="A new file with only the refused sarees (fix them first)">
          {retrying === b.id ? <Spinner className="h-4 w-4 text-white" /> : <RefreshCw className="h-4 w-4" />} Retry {s.refused}
        </button>
      )
    }
    return null
  }
  const moreMenu = (b) => {
    const s = stateOf(b)
    return (
      <Menu label={`More actions for ${b.batchCode}`} items={[
        s.uploaded && s.open && s.next !== 'qc' && { label: 'Read a QC result', icon: FileCheck2, onClick: () => ask('qc', b) },
        !s.uploaded && s.open && { label: 'I have its QC result', icon: FileCheck2, onClick: () => ask('qc', b) },
        { label: s.uploaded ? 'Mark live sarees' : 'Some are live already', icon: CheckCircle2, onClick: () => ask('live', b) },
        s.uploaded && { label: 'Edit the upload reference', icon: Pencil, onClick: () => ask('upload', b) },
        s.canUndo && { label: 'Not uploaded after all', icon: Undo2, onClick: () => ask('undo', b) },
        s.open && { label: 'Remake the file', icon: RefreshCw, disabled: remaking !== null, onClick: () => remake(b), hint: "The same file again, with the account's current template" },
        s.total > 1 && { label: 'Leave sarees out', icon: LogOut, onClick: () => ask('leave', b) },
        { label: 'Delete', icon: Trash2, danger: true, onClick: () => setDialog({ type: 'delete', batches: [b] }) },
      ]} />
    )
  }

  const deleting = dialog?.type === 'delete' ? dialog.batches : []
  const wereUploaded = deleting.filter((b) => b.uploadedAt)

  return (
    <>
      <PageHeader
        title="Catalogues"
        subtitle="Every file you made, one per seller account. Upload it on the seller panel, then follow it here until it is live."
        actions={<Link to="/new-catalogue" className="btn-primary lg:hidden"><Plus className="h-4 w-4" /> New catalogue</Link>}
      />

      <div className="card overflow-clip">
        <div className="flex gap-5 overflow-x-auto border-b border-slate-200 px-4" role="group" aria-label="Status">
          {[{ status: '', label: 'All', count: all }, ...STATUSES.map((s) => ({ ...s, label: s.status, count: data?.counts[s.status] ?? 0 }))].map((s) => (
            <button key={s.label} type="button" title={s.hint} aria-pressed={status === s.status} onClick={() => set({ status: s.status })}
              className={`tab -mb-px ${status === s.status ? 'tab-active' : ''}`}>
              {s.label}{' '}
              <span className={`rounded px-1.5 text-xs leading-5 ${s.status === 'Needs fixing' && s.count ? 'bg-zari-200 font-semibold text-slate-900' : 'bg-slate-100 text-slate-600'}`}>{data ? s.count : '–'}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 border-b border-slate-200 p-3 sm:px-4 lg:flex">
          <SearchInput className="max-lg:col-span-2 lg:w-80" value={q} onChange={(v) => set({ q: v })} placeholder="SKU, NC- code or reference" />
          <Select className="lg:w-44" value={marketplace} onChange={(v) => set({ marketplace: v, account: '' })} options={['Flipkart', 'Meesho']} placeholder="All marketplaces" aria-label="Marketplace" isClearable />
          <Select className="lg:w-64" value={account} onChange={(v) => set({ account: v })} placeholder="All seller accounts" aria-label="Seller account" isClearable
            options={accounts.filter((a) => !marketplace || a.marketplace === marketplace).map((a) => ({ value: a.id, label: `${a.label} (${a.marketplace})` }))} />
          {filtersOn && <button type="button" className="btn-ghost" onClick={() => setParams({}, { replace: true })}><RotateCcw className="h-4 w-4" /> Clear filters</button>}
        </div>

        {chosen.length > 0 && (
          <div className="sticky top-14 z-10 flex flex-wrap items-center gap-2 border-b border-indigo-200 bg-indigo-50 px-4 py-2" role="region" aria-label="Selected catalogues">
            <p className="mr-1 text-sm font-semibold text-indigo-900">{chosen.length} selected</p>
            <a className="btn-secondary px-3 py-1.5" href={builderApi.zipUrl(chosen.map((b) => b.id))}><Download className="h-4 w-4" /> Download as ZIP</a>
            <button type="button" className="btn-secondary px-3 py-1.5 text-red-700 hover:text-red-800" onClick={() => setDialog({ type: 'delete', batches: chosen })}><Trash2 className="h-4 w-4" /> Delete</button>
            <button type="button" className="btn-ghost px-3 py-1.5" onClick={() => setSelected(new Map())}>Clear selection</button>
          </div>
        )}

        {error ? (
          <div className="p-4"><Alert title="The catalogues could not be loaded" action={<button type="button" className="btn-secondary px-3 py-1.5" onClick={load}><RefreshCw className="h-4 w-4" /> Try again</button>}>{error}</Alert></div>
        ) : data && !list.length ? (
          <EmptyState
            icon={Layers}
            title={filtersOn ? 'No catalogues match' : 'No catalogues yet'}
            message={filtersOn ? 'Try another status, account or search.' : 'Each file you make on New Catalogue appears here, one per seller account. You upload it on the seller panel, then mark it uploaded here.'}
            action={filtersOn
              ? <button type="button" className="btn-secondary" onClick={() => setParams({}, { replace: true })}>Clear filters</button>
              : <Link to="/new-catalogue" className="btn-primary"><Plus className="h-4 w-4" /> New catalogue</Link>}
          />
        ) : (
          <table className="stack-table w-full" aria-busy={loading}>
            <thead>
              <tr>
                <th className="th w-10"><input type="checkbox" checked={allTicked} onChange={() => tick(list, !allTicked)} aria-label="Select every catalogue on this page" /></th>
                <th className="th">Catalogue</th>
                <th className="th">Seller account</th>
                <th className="th">Sarees</th>
                <th className="th">Status</th>
                <th className="th md:max-[1200px]:hidden">Made</th>
                <th className="th"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className={loading && data ? 'opacity-60' : ''}>
              {!data ? <SkeletonRows rows={6} cols={7} /> : list.map((b) => {
                const s = stateOf(b)
                return (
                  <tr key={b.id} className={`border-t border-slate-100 ${selected.has(b.id) ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}>
                    <td className="td stack-corner"><input type="checkbox" checked={selected.has(b.id)} onChange={(e) => tick([b], e.target.checked)} aria-label={`Select ${b.batchCode}`} /></td>
                    <td className="td stack-title">
                      <button type="button" className="group flex w-full cursor-pointer items-center gap-3 text-left" onClick={() => show(b)}>
                        <span className="md:max-[1200px]:hidden"><ProductThumb size="sm" src={b.rows[0]?.images?.[0]} /></span>
                        <span className="min-w-0">
                          <span className="block font-semibold text-slate-900 group-hover:text-indigo-700 group-hover:underline">{b.batchCode}</span>
                          <span className="block truncate text-xs text-slate-500">{b.category?.name}</span>
                        </span>
                      </button>
                    </td>
                    <td className="td" data-label="Seller account"><span className="flex flex-wrap items-center gap-2"><MarketplaceTag marketplace={b.marketplace} /> <span className="text-slate-800">{b.account.label}</span></span></td>
                    <td className="td min-[1200px]:whitespace-nowrap" data-label="Sarees">{sarees(s.total)}{s.live > 0 && `, ${s.live} live`}{s.refused > 0 && <span className="font-medium text-red-700">, {s.refused} refused</span>}</td>
                    <td className="td" data-label="Status"><Badge status={b.uploadStatus} /></td>
                    <td className="td whitespace-nowrap md:max-[1200px]:hidden" data-label="Made">{when(b.createdAt)}</td>
                    <td className="td whitespace-nowrap stack-actions">
                      <div className="flex items-center justify-end gap-1">
                        {nextButton(b)}
                        <a className="btn-icon" href={builderApi.batchFileUrl(b.id)} onClick={() => setTimeout(load, 1500)} aria-label={`Download ${b.batchCode}`} title="Download the file"><Download className="h-4 w-4" /></a>
                        {moreMenu(b)}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        {data && data.total > data.limit && (
          <div className="flex justify-end border-t border-slate-200 px-4 py-2.5 text-sm text-slate-600">
            <Pagination page={data.page} limit={data.limit} total={data.total} onPage={(p) => set({ page: p > 1 ? String(p) : '' })} />
          </div>
        )}
      </div>

      <CatalogueDetails batch={opened} onClose={() => setOpenId(null)} onDownload={() => setTimeout(load, 1500)}
        onFix={(sku) => ask('fix', opened, { sku })} onRelease={(sku) => ask('release', opened, { sku })}
        actions={opened && <>{nextButton(opened)}<span className="order-last ml-auto">{moreMenu(opened)}</span></>} />

      <MarkUploadedModal batch={of('upload')} onClose={closeDialog} onSaved={load} />
      <MarkLiveModal batch={of('live')} onClose={closeDialog} onSaved={load} />
      <QcResultModal batch={of('qc')} onClose={closeDialog} onSaved={load} />
      <FixRowModal batch={of('fix')} sku={dialog?.sku} onClose={closeDialog} onSaved={load} />
      <LeaveOutModal batch={of('leave')} onClose={closeDialog} onSaved={load} />

      <Modal open={Boolean(remakeOpen)} onClose={() => { setRemakeAsk(null); setRemakeWarn(null) }} title={`Remake ${remakeOpen?.batch.batchCode}`}>
        {remakeOpen && <RemakePrompts batch={remakeOpen.batch} ask={remakeAsk} setAsk={setRemakeAsk} warn={remakeWarn} setWarn={setRemakeWarn} remaking={remaking} remake={remake} />}
      </Modal>
      <Modal open={Boolean(retryAsk)} onClose={() => setRetryAsk(null)} title={`Retry ${retryAsk?.batch.batchCode}`}
        footer={<>
          <button type="button" className="btn-ghost" onClick={() => setRetryAsk(null)}>Cancel</button>
          {retryAsk?.warnings && <button type="button" className="btn-primary" disabled={retrying !== null} onClick={() => retry(retryAsk.batch, { acceptWarnings: true })}>Make it anyway</button>}
          {retryAsk?.fields && <button type="button" className="btn-primary" disabled={retrying !== null || retryAsk.fields.some((k) => !retryAsk.values[k].trim())} onClick={() => retry(retryAsk.batch, { fill: retryAsk.values })}>Retry</button>}
        </>}>
        {retryAsk?.warnings && (
          <div className="text-sm text-slate-700">
            <p className="mb-2">These photo listings may be refused as the same product again. Change their main photo with <b>Fix</b> first, or make the file anyway.</p>
            <ul className="list-disc space-y-1 pl-5 text-xs">{retryAsk.warnings.map((w) => <li key={w.sku}>{w.message}</li>)}</ul>
          </div>
        )}
        {retryAsk?.fields && (
          <div className="space-y-3 text-sm text-slate-700">
            <p>The {retryAsk.batch.marketplace} template now asks for this, and these sarees don't have it yet. Type it once for all of them:</p>
            {retryAsk.fields.map((k) => (
              <label key={k} className="block"><span className="label">{k}</span>
                <input className="input" inputMode="decimal" autoFocus value={retryAsk.values[k]} onChange={(e) => setRetryAsk((x) => ({ ...x, values: { ...x.values, [k]: e.target.value } }))} /></label>
            ))}
          </div>
        )}
      </Modal>

      <ConfirmDialog open={dialog?.type === 'release'} onClose={closeDialog} onConfirm={release} loading={busy} title={`Release ${dialog?.sku}?`} confirmLabel="Release"
        message={`${dialog?.sku} leaves ${dialog?.batch?.batchCode} on its own; the other sarees stay as they are. Its SKU is freed on ${dialog?.batch?.account.label} and it stays in Products, so you can fix it and save it again in a new catalogue.`} />
      <ConfirmDialog open={dialog?.type === 'undo'} onClose={closeDialog} onConfirm={undo} loading={busy} title="Mark as not uploaded?" confirmLabel="Mark not uploaded"
        message={`Use this if ${dialog?.batch?.batchCode} never reached ${dialog?.batch?.account.label}. Its sarees go back to "not uploaded" and its reference is cleared.`} />
      <ConfirmDialog open={dialog?.type === 'delete'} onClose={closeDialog} onConfirm={remove} loading={busy} danger
        title={deleting.length === 1 ? `Delete ${deleting[0].batchCode}?` : `Delete ${deleting.length} catalogues?`} confirmLabel={deleting.length === 1 ? 'Delete' : `Delete ${deleting.length}`}
        message={<>
          <p>{deleting.length === 1 ? 'Only do this if the file was not uploaded, for example when the marketplace rejected it.' : `This deletes ${deleting.map((b) => b.batchCode).join(', ')}. Only do this for files that were not uploaded.`} SKUs that are not live become free to use again.</p>
          {wereUploaded.length > 0 && <p className="mt-2 font-semibold text-red-700">{wereUploaded.map((b) => b.batchCode).join(', ')} {wereUploaded.length === 1 ? 'is' : 'are'} marked as uploaded. This can't be undone.</p>}
        </>} />
    </>
  )
}
