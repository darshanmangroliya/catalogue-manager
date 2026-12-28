import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleCheck, Download, ExternalLink, Wrench, X } from 'lucide-react'
import MarketplaceTag from '../ui/MarketplaceTag.jsx'
import Select from '../ui/Select.jsx'
import Spinner from '../ui/Spinner.jsx'
import { FreshTemplateBox } from '../wizard/designParts.jsx'
import { SELLER_PANELS } from '../upload/UploadDialogs.jsx'
import RefusedSaree from './RefusedSaree.jsx'
import NewRefusedWords from './NewRefusedWords.jsx'
import { useApp } from '../../context/AppContext.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { qcFixApi } from '../../api/qcFix.js'
import { templatesApi } from '../../api/templates.js'
import { apiError } from '../../api/client.js'
import { emptyAnswer, nothingToFix, openItems, splitSarees, toBlob, toPlan } from '../../utils/qcFix.js'

const sarees = (n) => `${n} saree${n === 1 ? '' : 's'}`

function save({ name, base64 }) {
  const url = URL.createObjectURL(toBlob(base64))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

// One result file: whose it is, why each saree was refused, and the Fix button that makes the corrected file.
export default function FailedFile({ file, onRemove }) {
  const { accounts } = useApp()
  const toast = useToast()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(null) // 'read' | 'fix' | 'template'
  const [answers, setAnswers] = useState({})
  const [problems, setProblems] = useState([])
  const [done, setDone] = useState(null)
  const [full, setFull] = useState(true)

  const read = useCallback(async (accountId) => {
    setBusy('read'); setError(null)
    try {
      setData(await qcFixApi.analyse(file, accountId))
      setProblems([])
    } catch (err) {
      setError(apiError(err).message)
    } finally {
      setBusy(null)
    }
  }, [file])
  useEffect(() => { read() }, [read])

  const patch = (row, change) => {
    setAnswers((x) => ({ ...x, [row]: { ...(x[row] || emptyAnswer()), ...change } }))
    setProblems((x) => x.filter((p) => p.row !== row))
  }
  // The same answer for every saree that asks for the same detail (e.g. the parcel size).
  const forAll = (header, value) => setAnswers((x) => {
    const next = { ...x }
    for (const s of data.sarees) if (s.asks.some((a) => a.header === header)) next[s.row] = { ...(next[s.row] || emptyAnswer()), values: { ...next[s.row]?.values, [header]: value } }
    return next
  })

  const addTemplate = async (f) => {
    setBusy('template')
    try {
      await templatesApi.uploadAccountFile(data.template.id, data.account.id, f)
      toast(`New template added for ${data.account.label}.`)
      await read(data.account.id)
    } catch (err) {
      toast(apiError(err).message, 'error', 'Template not added')
    } finally {
      setBusy(null)
    }
  }

  const groups = data ? splitSarees(data.sarees, answers) : null
  const rest = data?.rest || []
  const withRest = full && rest.length > 0
  const inFile = groups ? groups.send.length + (withRest ? rest.length : 0) : 0
  const fix = async () => {
    setBusy('fix'); setError(null); setProblems([])
    try {
      const res = await qcFixApi.fix(file, data.account.id, toPlan(groups.send, answers), withRest)
      setDone(res)
      if (res.file) save(res.file)
    } catch (err) {
      setProblems(err.response?.data?.problems || [])
      setError(apiError(err).message)
    } finally {
      setBusy(null)
    }
  }

  const market = data?.marketplace
  const panel = SELLER_PANELS[market]
  const choices = accounts.filter((a) => a.marketplace === market)
  const canSend = groups && groups.send.length + groups.waiting.length > 0
  const nothing = data?.template && data.account && !done ? nothingToFix(data) : null
  const tracked = data?.sarees.some((s) => s.madeIn)

  return (
    <section className="card overflow-hidden" aria-label={file.name}>
      <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
            {data && <MarketplaceTag marketplace={market} />}
            {data?.account ? data.account.label : data ? 'Which account is this?' : 'Reading the file…'}
          </h2>
          <p className="mt-0.5 text-sm break-all text-slate-500">{file.name}</p>
          {data && <p className="mt-1 text-sm text-slate-700">
            {sarees(data.counts.total)}: {data.counts.refused} refused{data.counts.live > 0 && `, ${data.counts.live} passed`}{data.counts.waiting > 0 && (market === 'Meesho' ? `, ${data.counts.waiting} with no problem shown` : `, ${data.counts.waiting} without a result yet`)}
          </p>}
        </div>
        <button type="button" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label={`Close ${file.name}`} onClick={onRemove}><X className="h-5 w-5" /></button>
      </header>

      <div className="px-5 py-4">
        {busy === 'read' && <p className="flex items-center gap-2 text-sm text-slate-500"><Spinner className="h-4 w-4" /> Finding out why each saree was refused…</p>}
        {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {nothing && (
          <div role="status" className="mb-4 flex gap-3 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-green-900">
            <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-green-600" />
            <div>
              <p className="font-semibold">{nothing.title}</p>
              <p className="mt-0.5 text-sm">{nothing.text}</p>
            </div>
          </div>
        )}

        {data && !done && !data.account?.sure && (
          <div className="mb-4 max-w-md">
            <label className="label" htmlFor={`account-${file.name}`}>Seller account</label>
            <Select inputId={`account-${file.name}`} value={data.account?.id || ''} onChange={(v) => { if (v && v !== data.account?.id) { setAnswers({}); read(v) } }} options={choices.map((a) => ({ value: a.id, label: a.label }))} placeholder={`Choose the ${market} account`} />
            {data.account && <p className="mt-1 text-xs text-slate-500">Matched by {data.account.how}. Change it if it's wrong: the corrected file is made for this account.</p>}
          </div>
        )}
        {data?.account && !data.template && (
          <p className="text-sm text-slate-700">There is no {market} template in the app yet. Add it on <Link className="text-indigo-600 underline" to="/templates">Platform Templates</Link>, then add this file again.</p>
        )}

        {data?.newWords?.length > 0 && !done && <NewRefusedWords words={data.newWords} onAdded={() => read(data.account.id)} />}
        {done ? <Done data={data} done={done} panel={panel} full={withRest} /> : data?.template && data.account && (
          <>
            <ul className="divide-y divide-slate-200">
              {data.sarees.map((s) => (
                <RefusedSaree key={s.row} saree={s} marketplace={market} panel={panel} columns={data.columns} answer={answers[s.row] || emptyAnswer()}
                  problems={problems.filter((p) => p.row === s.row)} onChange={(c) => patch(s.row, c)} onForAll={data.sarees.length > 1 ? forAll : null}
                  sharedWith={(h) => data.sarees.filter((x) => x.asks.some((a) => a.header === h)).length} />
              ))}
            </ul>

            {canSend && data.template.problem && (
              <div className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                <p>{data.template.problem}</p>
                <FreshTemplateBox marketplace={market} label={data.account.label} fileName={data.template.fileName} busy={busy === 'template'} onFile={addTemplate} />
              </div>
            )}

            {canSend && rest.length > 0 && (
              <fieldset className="mt-4 rounded-lg border border-slate-200 p-3 text-sm text-slate-700">
                <legend className="px-1 font-medium text-slate-900">What goes in the new file?</legend>
                <label className="flex items-start gap-2"><input type="radio" className="mt-1 h-4 w-4" name={`full-${file.name}`} checked={full} onChange={() => setFull(true)} />
                  <span><b className="font-medium">Full file:</b> the corrected sarees and the {rest.length} other{rest.length === 1 ? '' : 's'} with no problem.<br /><span className="text-slate-500">Cancel the old upload on {market} before you upload this one, or these sarees may be listed twice.</span></span></label>
                <label className="mt-2 flex items-start gap-2"><input type="radio" className="mt-1 h-4 w-4" name={`full-${file.name}`} checked={!full} onChange={() => setFull(false)} />
                  <span><b className="font-medium">Only the corrected sarees:</b> choose this when the others are live or in QC already.</span></label>
              </fieldset>
            )}

            {data.sarees.length > 0 && (
              <div className="mt-4 flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm text-slate-600">
                  <p>{[
                    groups.send.length && `${sarees(groups.send.length)} ready to send again`,
                    groups.waiting.length && `${groups.waiting.length} still need${groups.waiting.length === 1 ? 's' : ''} your answer`,
                    groups.duplicates.length && `${groups.duplicates.length} already listed, left out`,
                    groups.skipped.length && `${groups.skipped.length} left out by you`,
                  ].filter(Boolean).join(' · ')}</p>
                  {groups.waiting.length > 0 && (
                    <ul className="mt-1 list-disc pl-5 text-amber-800" aria-label="Still needed for Fix">
                      {groups.waiting.map((s) => <li key={s.row}>{s.sku}: {openItems(s, answers[s.row]).map((h) => (h === 'confirm' ? 'tick the box' : `correct ${h}`)).join(', ')}</li>)}
                    </ul>
                  )}
                </div>
                {canSend ? (
                  <button type="button" className="btn-primary shrink-0" onClick={fix} disabled={Boolean(busy) || !groups.send.length || Boolean(data.template.problem)}>
                    {busy === 'fix' ? <Spinner className="h-4 w-4 text-white" /> : <Wrench className="h-4 w-4" />} {withRest && groups.send.length ? `Fix and download all ${inFile}` : `Fix ${sarees(groups.send.length)}`}
                  </button>
                ) : tracked ? (
                  <button type="button" className="btn-primary shrink-0" onClick={fix} disabled={Boolean(busy)}>
                    {busy === 'fix' && <Spinner className="h-4 w-4 text-white" />} Save the result
                  </button>
                ) : <p className="text-sm font-medium text-slate-700">Nothing to upload again.</p>}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}

function Done({ data, done, panel, full }) {
  const duplicates = done.leftOut.filter((x) => x.duplicate)
  const others = done.leftOut.filter((x) => !x.duplicate)
  return (
    <div className="space-y-4 text-sm text-slate-700">
      {done.file ? (
        <>
          <p className="rounded-lg bg-green-50 px-3 py-2 font-medium text-green-900">The corrected file is ready with {sarees(done.sent.length)}.</p>
          <ol className="list-decimal space-y-3 pl-5">
            <li><button type="button" className="btn-secondary px-2.5 py-1.5" onClick={() => save(done.file)}><Download className="h-4 w-4" /> Download again</button>
              {data.marketplace === 'Flipkart' && <p className="mt-1 text-xs text-slate-500">Keep the name <b className="break-all">{done.file.name}</b>. Flipkart takes it only under this name.</p>}</li>
            {full && <li>Cancel the old upload on {data.marketplace}, so these sarees aren't listed twice.</li>}
            <li><a className="btn-secondary px-2.5 py-1.5" href={panel.url} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> Open {panel.name}</a>
              <p className="mt-1">Sign in to <b>{data.account.label}</b> and upload the file there.</p></li>
            <li>{done.batch
              ? <>Mark it uploaded on <Link className="text-indigo-600 underline" to="/history">Upload History</Link>. It is there as {done.batch.batchCode}.</>
              : "These sarees weren't all made in this app, so Upload History doesn't track this file."}</li>
          </ol>
        </>
      ) : (
        <p className="rounded-lg bg-green-50 px-3 py-2 font-medium text-green-900">Saved. {done.recorded.join(', ')} on <Link className="underline" to="/history">Upload History</Link> now shows these sarees as refused, with the reason.</p>
      )}
      {duplicates.length > 0 && <p><b>Left out, already listed:</b> {duplicates.map((x) => x.sku).join(', ')}. Update the live listings instead.</p>}
      {others.length > 0 && <p><b>Left out, still to correct:</b> {others.map((x) => x.sku).join(', ')}.</p>}
      {done.settings.length > 0 && (
        <div className="rounded-lg bg-amber-50 p-3 text-amber-900">
          <p className="font-medium">Save these in your settings too, or the next file may be refused for the same reason:</p>
          <ul className="mt-1 list-disc pl-5">{done.settings.map((s) => <li key={s.header}>{s.header}: {s.value} (on {s.where})</li>)}</ul>
        </div>
      )}
    </div>
  )
}
