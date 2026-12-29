import AccountCatalogue from '../models/AccountCatalogue.js'
import AccountTemplateFile from '../models/AccountTemplateFile.js'
import CatalogueBatch, { addEvent } from '../models/CatalogueBatch.js'
import PlatformTemplate from '../models/PlatformTemplate.js'
import SareeCategory from '../models/SareeCategory.js'
import SellerAccount from '../models/SellerAccount.js'
import { nextSequence } from '../models/Counter.js'
import ApiError from '../utils/ApiError.js'
import { fromMap, toMap } from '../utils/mapKeys.js'
import { buildFile, findWords, valuesFor } from '../services/catalogueBuilder.service.js'
import { ownerOf, wrongAccountProblem } from '../services/flipkartTemplateOwner.service.js'
import { readFailedFile, withoutSarees } from '../services/qcFile.service.js'
import { asRowTemplate, newRefusedWords, planRow, problemsWith, splitReasons, toRow } from '../services/qcPlan.service.js'
import { effectiveTemplate, eventsOf, mainPhotoClash, marketplaceFileName, qcSummary, safeName, sareeCount, saveQcSummary, serializeBatch } from './catalogueBuilder.controller.js'
import { loadMeeshoWords } from './meeshoWords.controller.js'
import { rulesFor } from '../services/wordRules.service.js'

// Failed QC: any result file from Seller Hub or the Supplier Panel, for any account, whether or not this app made
// it. analyse says why each saree was refused and what can be done; fix writes the corrected sarees into that same
// account's own template. Nothing is stored between the two: the file is sent again with the answers.

const str = (v) => (v === null || v === undefined ? '' : String(v).trim())
// A Flipkart file name without a browser's " (1)" and its .xls / .xlsx ending.
const baseName = (s) => marketplaceFileName('Flipkart', s, '').replace(/\.xlsx?$/i, '').toLowerCase()
const oid = /^[0-9a-f]{24}$/i

/** Which seller account a result file belongs to: { account, how, sure } or { account: null }. */
async function accountFor(file, fileName, wantedId) {
  const accounts = await SellerAccount.find({ marketplace: file.marketplace })
  if (!accounts.length) throw ApiError.badRequest(`This is a ${file.marketplace} file, but there is no ${file.marketplace} account yet. Add it on Seller Accounts first.`)
  // Flipkart writes the seller's key into the file name, so there is no doubt.
  const owner = file.marketplace === 'Flipkart' ? await ownerOf(fileName) : null
  if (owner) {
    if (wantedId && String(owner._id) !== wantedId) throw ApiError.badRequest(`This file was downloaded on ${owner.label}'s Flipkart account, so it can only be fixed for ${owner.label}.`)
    return { account: accounts.find((a) => String(a._id) === String(owner._id)), how: 'the seller code in the file name', sure: true }
  }
  if (wantedId) {
    const account = accounts.find((a) => String(a._id) === wantedId)
    if (!account) throw ApiError.badRequest(`Choose a ${file.marketplace} account: this is a ${file.marketplace} file.`)
    return { account, how: 'chosen by you', sure: false }
  }
  if (accounts.length === 1) return { account: accounts[0], how: `your only ${file.marketplace} account`, sure: false }
  // Otherwise the account whose own details (brand, manufacturer …) or made files match the sarees best.
  const batches = await CatalogueBatch.find({ marketplace: file.marketplace, 'rows.skuKey': { $in: file.rows.map((r) => r.skuKey) } }).select('account').lean()
  const scores = accounts.map((account) => {
    const mine = Object.entries(fromMap(account.listingDefaults)).filter(([, v]) => str(v))
    const same = mine.filter(([h, v]) => file.rows.some((r) => str(r.values[h]).toLowerCase() === str(v).toLowerCase())).length
    return { account, same, made: batches.some((b) => String(b.account) === String(account._id)) ? 1 : 0 }
  }).sort((a, b) => b.same - a.same || b.made - a.made)
  const [first, second] = scores
  if (first.same > second.same) return { account: first.account, how: 'the brand and address in the file', sure: false }
  if (first.made > second.made) return { account: first.account, how: 'the SKUs made for it in this app', sure: false }
  return { account: null }
}

async function prepare(req) {
  if (!req.file) throw ApiError.badRequest('Choose the QC result file you downloaded from the seller panel.')
  const fileName = req.file.originalname
  let file
  try {
    file = await readFailedFile(req.file.buffer)
  } catch (err) {
    if (err.code === 'BAD_FILE') throw ApiError.badRequest(err.message)
    throw err
  }
  const wantedId = oid.test(req.body?.accountId || '') ? req.body.accountId : null
  const found = await accountFor(file, fileName, wantedId)
  if (!found.account) return { file, fileName, ...found }
  const { account } = found

  // The files this app made that hold these sarees on this account (newest first).
  const batches = await CatalogueBatch.find({ account: account._id, 'rows.skuKey': { $in: file.rows.map((r) => r.skuKey) } }).sort({ createdAt: -1 })
  const batchOf = new Map()
  // Flipkart keeps the file's name, so a result file is matched to the made file it came from: an old result can't
  // mark sarees of a newer file that is still waiting for QC.
  const isFrom = (b) => file.marketplace !== 'Flipkart' || !b.downloadName || baseName(b.downloadName) === baseName(fileName)
  for (const b of batches.filter(isFrom)) for (const r of b.rows) if (!batchOf.has(r.skuKey)) batchOf.set(r.skuKey, b)

  // The account's current template, to write the corrected sarees into.
  const templates = await PlatformTemplate.find({ marketplace: file.marketplace }).sort({ updatedAt: -1 })
  const used = batches[0] && templates.find((t) => String(t._id) === String(batches[0].template))
  const template = used || templates.find((t) => t.sheetName.toLowerCase() === file.sheetName.toLowerCase()) || null
  if (!template) return { file, fileName, ...found, batchOf, template: null }
  const own = await AccountTemplateFile.findOne({ template: template._id, account: account._id })
  const effective = effectiveTemplate(template, own)
  const templateFileName = own ? own.fileName : template.fileName

  const category = batches[0] ? await SareeCategory.findById(batches[0].category) : null
  const preset = category?.presets.find((p) => String(p.template) === String(template._id))
  const meesho = file.marketplace === 'Meesho' ? await loadMeeshoWords() : []
  const words = { meesho, rules: await rulesFor({ marketplace: file.marketplace, category: category?.name, meeshoWords: meesho }) }
  const configured = valuesFor(effective, { accountValues: fromMap(account.listingDefaults), categoryValues: fromMap(preset?.values) }, { extra: {} })
  return { file, fileName, ...found, batches, batchOf, template, own, effective, templateFileName, category, words, configured, templateProblem: await templateProblem({ file, fileName, account, own, templateFileName }) }
}

// Flipkart takes a downloaded template back once, and only from the account that downloaded it.
async function templateProblem({ file, fileName, account, own, templateFileName }) {
  if (file.marketplace !== 'Flipkart') return null
  const wrong = await wrongAccountProblem(templateFileName, account, { as: own ? 'copy' : 'shared' })
  if (wrong) return wrong
  const name = marketplaceFileName('Flipkart', templateFileName, '')
  const usedUp = baseName(name) === baseName(fileName) ||
    (await CatalogueBatch.exists({ account: account._id, downloadName: name, uploadedAt: { $ne: null } }))
  return usedUp ? `${account.label}'s current template (${name}) was uploaded to Flipkart already, and Flipkart takes each downloaded template only once. Download a new one and add it here.` : null
}

const groupOf = (values) => str(Object.entries(values).find(([h]) => /^group id$/i.test(h))?.[1])

function plansFor(ctx) {
  const refused = ctx.file.rows.filter((r) => r.result === 'rejected')
  return refused.map((r) => {
    const group = groupOf(r.values)
    const heldBy = group ? refused.filter((x) => x !== r && groupOf(x.values) === group && splitReasons(x.reason).length).map((x) => x.sku) : []
    return { row: r, plan: planRow({ template: ctx.effective, values: r.values, reason: r.reason, configured: ctx.configured, words: ctx.words, heldBy }) }
  })
}

// Meesho takes or refuses a file as a whole: one flagged saree holds back the others, which come back without a
// result. They go into the corrected file too, unless this app knows that they are live already.
async function restOf(ctx) {
  if (ctx.file.marketplace !== 'Meesho') return []
  const rows = ctx.file.rows.filter((r) => !r.result)
  const live = await AccountCatalogue.find({ account: ctx.account._id, status: 'Uploaded', sellerSkuKey: { $in: rows.map((r) => r.skuKey) } }).select('sellerSkuKey').lean()
  return rows.filter((r) => !live.some((l) => l.sellerSkuKey === r.skuKey))
}

const photosOf = (template, values) => toRow(template, values).images

// POST /api/qc-fix/analyse  (multipart: file, accountId?)  — why each saree was refused. Changes nothing.
export async function analyse(req, res) {
  const ctx = await prepare(req)
  const count = (result) => ctx.file.rows.filter((r) => r.result === result).length
  const out = {
    fileName: ctx.fileName,
    marketplace: ctx.file.marketplace,
    counts: { total: ctx.file.rows.length, refused: count('rejected'), live: count('live'), waiting: count(null) },
    account: ctx.account ? { id: String(ctx.account._id), label: ctx.account.label, storeName: ctx.account.storeName, how: ctx.how, sure: ctx.sure } : null,
    template: ctx.template ? { id: String(ctx.template._id), name: ctx.template.name, fileName: ctx.templateFileName, problem: ctx.templateProblem } : null,
    sarees: [],
    rest: [], // the other sarees of the file that can go along
  }
  if (!ctx.account || !ctx.template) return res.json(out)

  out.rest = (await restOf(ctx)).map((r) => r.sku)
  out.newWords = ctx.file.marketplace === 'Meesho' ? newRefusedWords(ctx.file.rows.filter((r) => r.result === 'rejected').map((r) => r.reason), ctx.words.meesho) : []
  const plans = plansFor(ctx)
  // What this app knows about the live listings the duplicates match.
  const liveKeys = plans.map((p) => p.plan.live?.sku?.toUpperCase()).filter(Boolean)
  const known = new Map()
  if (liveKeys.length) {
    const made = await CatalogueBatch.find({ account: ctx.account._id, 'rows.skuKey': { $in: liveKeys } }).select('rows').lean()
    for (const b of made) for (const r of b.rows) if (liveKeys.includes(r.skuKey)) known.set(r.skuKey, { price: r.price, mrp: r.mrp, image: r.images?.[0] || null })
  }
  const columns = ctx.effective.columns.filter((c) => !['system', 'formula'].includes(c.source))
  out.columns = columns.map((c) => ({ header: c.header, options: c.options || [], multi: Boolean(c.multi), maxLength: c.maxLength || null, maxValues: c.maxValues || null, image: /^image/.test(c.rowField || '') }))
    .filter((c) => !columns.some((x) => x.header === c.header && x.rowField === 'sku') && !/^group id$/i.test(c.header))
  out.sarees = plans.map(({ row, plan }) => {
    const r = toRow(ctx.effective, row.values)
    const { values: _values, ...rest } = plan
    return {
      row: row.row,
      sku: row.sku,
      ...rest,
      live: plan.live && { ...plan.live, url: plan.live.fsn && ctx.file.marketplace === 'Flipkart' ? `https://www.flipkart.com/product/p/itme?pid=${plan.live.fsn}` : null, now: known.get(plan.live.sku?.toUpperCase()) || null },
      price: r.price || null,
      mrp: r.mrp || null,
      stock: str(Object.entries(row.values).find(([h]) => /^(stock|inventory)$/i.test(h))?.[1]) || null,
      images: r.images,
      details: row.values,
      madeIn: ctx.batchOf.get(row.skuKey)?.batchCode || null,
    }
  })
  res.json(out)
}

// POST /api/qc-fix/fix  (multipart: file, accountId, plan)
// plan: { sarees: [{ row, values: { header: value }, confirmed }], full }, the sarees to send again. Duplicates can't
// be. full: the file's other sarees go along, unchanged (Meesho).
// Saves the QC result on the files this app made, and returns the corrected file for the same account.
export async function fix(req, res) {
  let wanted
  let full = false
  try {
    ({ sarees: wanted, full = false } = JSON.parse(req.body?.plan || '{}'))
  } catch { /* reported below */ }
  if (!Array.isArray(wanted) || wanted.some((w) => !Number.isInteger(w?.row) || (w.values && typeof w.values !== 'object'))) throw ApiError.badRequest('The answers could not be read. Reload the page and try again.')
  const ctx = await prepare(req)
  if (!ctx.account) throw ApiError.badRequest('Choose the seller account this file belongs to.')
  if (ctx.account.status !== 'active') throw ApiError.badRequest(`${ctx.account.label} is switched off. Turn it on in Seller Accounts first.`)
  if (!ctx.template) throw ApiError.badRequest(`Upload the ${ctx.file.marketplace} template on Platform Templates first.`)

  const plans = plansFor(ctx)
  const problems = []
  const chosen = []
  for (const w of wanted) {
    const hit = plans.find((p) => p.row.row === w.row)
    if (!hit) throw ApiError.badRequest('A chosen saree was not refused in this file. Reload the page and try again.')
    const { row, plan } = hit
    const problem = (message, header = null) => problems.push({ row: row.row, sku: row.sku, header, message })
    if (plan.kind === 'duplicate') {
      problem(`${row.sku} is already listed on ${ctx.account.label}${plan.live.sku ? ` as ${plan.live.sku}` : ''}, so it can't be sent again.`)
      continue
    }
    const values = { ...plan.values }
    for (const [h, v] of Object.entries(w.values || {})) {
      const c = ctx.effective.columns.find((x) => x.header === h)
      if (!c || ['system', 'formula'].includes(c.source) || c.rowField === 'sku') throw ApiError.badRequest(`${h} can't be changed here.`)
      values[h] = str(v)
    }
    const changed = Object.keys({ ...values, ...row.values }).filter((h) => str(values[h]) !== str(row.values[h]))
    for (const a of plan.asks) {
      if (a.mustChange && str(values[a.header]) === a.value && !(a.mayKeep && w.confirmed)) problem(`${a.header}: ${a.why}.`, a.header)
      else if (!(a.mayKeepWord && w.confirmed) && findWords(values[a.header], a.avoid).length) problem(`${a.header}: ${a.why}.`, a.header)
    }
    if (plan.confirm && !w.confirmed && !changed.length) problem(`Tick “${plan.confirm}”, or correct a detail, before sending ${row.sku} again.`)
    for (const p of problemsWith(ctx.effective, values, ctx.words)) if (!problems.some((x) => x.row === row.row && x.header === p.header)) problem(p.message, p.header)
    const main = photosOf(ctx.effective, values)[0]
    if (main && main !== photosOf(ctx.effective, row.values)[0]) {
      const clash = await mainPhotoClash(main, row.skuKey)
      if (clash) problem(clash, ctx.effective.columns.find((c) => c.rowField === 'image1')?.header)
    }
    chosen.push({ row, plan, values, changed })
  }
  if (full && chosen.length) {
    for (const row of await restOf(ctx)) {
      for (const p of problemsWith(ctx.effective, row.values, ctx.words)) problems.push({ row: row.row, sku: row.sku, header: p.header, message: `${row.sku}: ${p.message}` })
      chosen.push({ row, plan: null, values: { ...row.values }, changed: [] })
    }
    chosen.sort((a, b) => a.row.row - b.row.row)
  }
  if (problems.length) return res.status(409).json({ error: { message: `Not made yet: ${problems[0].message}`, code: 'CHECK' }, problems })
  if (chosen.length && ctx.templateProblem) return res.status(409).json({ error: { message: ctx.templateProblem, code: 'FRESH_TEMPLATE' }, problems: [] })

  // The file first: if it can't be made, nothing is recorded.
  let file = null
  let rows = []
  if (chosen.length) {
    const inFile = (g) => ctx.file.rows.filter((r) => groupOf(r.values) === g).length
    rows = chosen.map(({ row, values }) => ({ ...toRow(ctx.effective, values), sku: row.sku }))
    // A colour left alone after the others stayed out is no longer a group.
    rows = rows.map((r) => (r.group && inFile(r.group) > 1 && !ctx.file.rows.some((x) => groupOf(x.values) === r.group && x.result === 'live') && rows.filter((x) => x.group === r.group).length === 1 ? { ...r, group: '' } : r))
    const source = ctx.own ? await AccountTemplateFile.findById(ctx.own._id).select('+file') : await PlatformTemplate.findById(ctx.template._id).select('+file')
    try {
      file = await buildFile(asRowTemplate(ctx.effective), await withoutSarees(source.file, ctx.effective), { meeshoWords: ctx.words.meesho, wordRules: ctx.words.rules }, rows)
    } catch (err) {
      throw ApiError.badRequest(err.message)
    }
  }

  const { batch, recorded } = await record(ctx, chosen, rows, file, req.user)
  // Corrections to details that are the same for many sarees belong in the settings too, or the next file repeats them.
  const settings = new Map()
  for (const { values, changed } of chosen) for (const h of changed) {
    const c = ctx.effective.columns.find((x) => x.header === h)
    if (['fixed', 'account', 'category'].includes(c?.source) && str(ctx.configured.get(h)) !== str(values[h])) settings.set(h, { header: h, value: values[h], where: { fixed: 'Platform Templates', account: 'Seller Accounts', category: 'Saree Categories' }[c.source] })
  }
  const downloadName = marketplaceFileName(ctx.file.marketplace, ctx.templateFileName, batch?.fileName || `${safeName(`Fixed ${ctx.account.label}`)}.xlsx`)
  res.json({
    file: file && { name: downloadName, base64: file.toString('base64') },
    sent: chosen.map((c) => c.row.sku),
    leftOut: plans.filter((p) => !chosen.some((c) => c.row === p.row)).map((p) => ({ sku: p.row.sku, duplicate: p.plan.kind === 'duplicate' })),
    recorded,
    batch: batch && serializeBatch(batch, { account: ctx.account, category: ctx.category, template: ctx.template }),
    settings: [...settings.values()],
  })
}

// Upload History: the result is saved on the files this app made, and the corrected sarees move into a new one, so
// the next QC result can be read the same way. Sarees made outside the app have no such record.
async function record(ctx, chosen, rows, file, user) {
  const parsed = { marketplace: ctx.file.marketplace, unmatched: 0, found: new Map(ctx.file.rows.map((r) => [r.skuKey, { ...r, reason: splitReasons(r.reason).join(' · ') || (r.result === 'rejected' ? 'Refused without a reason' : '') }])) }
  const current = [...new Set(ctx.batchOf.values())]
  for (const b of current) {
    // A saree in several made files is judged on the newest one only.
    const mine = new Map([...parsed.found].filter(([k]) => ctx.batchOf.get(k) === b))
    const summary = qcSummary(b, { ...parsed, found: mine })
    if (summary.live.length || summary.rejected.length) await saveQcSummary(b, summary)
  }
  const recorded = current.map((b) => b.batchCode)
  if (!chosen.length || !chosen.every((c) => ctx.batchOf.has(c.row.skuKey)) || !ctx.category) return { batch: null, recorded }

  const keys = new Set(chosen.map((c) => c.row.skuKey))
  const fixed = chosen.filter((c) => c.plan).length
  const newRows = chosen.map(({ row, changed, values }, i) => {
    const old = ctx.batchOf.get(row.skuKey).rows.find((r) => r.skuKey === row.skuKey)
    const extra = fromMap(old.extra)
    for (const h of changed) {
      const c = ctx.effective.columns.find((x) => x.header === h)
      if (c && !c.rowField && !/^group id$/i.test(h) && (c.source === 'row' || h in extra)) extra[h] = values[h]
    }
    const r = rows[i]
    return { sku: old.sku, skuKey: old.skuKey, productName: r.productName || old.productName, price: r.price, mrp: r.mrp, images: r.images, extra: toMap(extra), group: r.group }
  })
  const sources = current.filter((b) => b.rows.some((r) => keys.has(r.skuKey) && ctx.batchOf.get(r.skuKey) === b))
  const emptied = sources.filter((b) => b.rows.every((r) => keys.has(r.skuKey)))
  const batchCode = `NC-${await nextSequence('catalogue-batch', 3000)}`
  const batch = await CatalogueBatch.create({
    batchCode,
    marketplace: ctx.file.marketplace,
    account: ctx.account._id,
    category: ctx.category._id,
    template: ctx.template._id,
    rows: newRows,
    fileName: `${safeName(`${batchCode} ${ctx.account.label} ${ctx.category.name}`)}.xlsx`,
    downloadName: marketplaceFileName(ctx.file.marketplace, ctx.templateFileName, null),
    file,
    createdBy: user._id,
    // A file whose sarees all moved here is gone from the list, so its history comes along.
    events: [...emptied.flatMap(eventsOf).sort((a, b) => new Date(a.at) - new Date(b.at)), { at: new Date(), type: 'fixed', text: `${sareeCount(fixed)} refused at QC in ${sources.map((b) => b.batchCode).join(', ')}, corrected in this new file${fixed < newRows.length ? `, with ${sareeCount(newRows.length - fixed)} that had no problem` : ''}` }].slice(-50),
  })
  for (const b of sources) {
    if (emptied.includes(b)) { await b.deleteOne(); continue }
    b.rows = b.rows.filter((r) => !keys.has(r.skuKey))
    b.rejected = (b.rejected || []).filter((x) => !keys.has(x.skuKey))
    addEvent(b, 'retried', fixed < newRows.length ? `${sareeCount(newRows.length)} moved to ${batchCode}, ${fixed} of them corrected` : `${sareeCount(newRows.length)} corrected and moved to ${batchCode}`)
    await b.save()
  }
  await AccountCatalogue.updateMany({ account: ctx.account._id, source: 'app', sellerSkuKey: { $in: [...keys] }, status: { $in: ['Rejected', 'Processing'] } }, { $set: { status: 'Pending' } })
  return { batch, recorded }
}

