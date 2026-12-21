// Meesho returns analyser: reads the returns report from the Meesho Supplier Panel (and, optionally, the orders
// report for the same dates) and says which sarees come back, why, and what to change in each listing. Returns,
// cancellations and late dispatch are read by Meesho for every catalogue a supplier has, so fixing the worst SKUs
// lifts them all. No AI: reasons are grouped by the words in them.
//
// Meesho renames and moves report columns now and then, so columns are found by their header words, and the header
// row is looked for in the first rows (some downloads start with a title line).

const str = (v) => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim())
const lower = (v) => str(v).toLowerCase()
const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null)

// Reason groups, most specific first, each with what to change. `rto` groups are courier returns (the parcel never
// reached the buyer), the rest are customer returns.
export const REASON_GROUPS = [
  { key: 'wrong', name: 'Wrong saree or colour sent', re: /wrong (product|item|colou?r|saree|size)|different (product|item|saree)|another product|sent (the )?wrong/i,
    fix: 'A packing mistake: label every saree with its SKU, match it to the order label before sealing, and keep look-alike colours apart.' },
  { key: 'colour', name: 'Colour different from the photo', re: /\b(colou?rs?|shades?|faded|dull)\b/i,
    fix: 'Retake photo 1 in daylight without filters, and name the exact shade in the product name and Color (e.g. “Maroon”, not “Red”).' },
  { key: 'damaged', name: 'Damaged, torn, stained or used', re: /\b(damag\w*|defect\w*|torn|tear|holes?|stain\w*|dirty|used|broken|spoil\w*)\b/i,
    fix: 'Check every saree before packing, fold it in a sealed poly bag, and use a stronger mailer.' },
  { key: 'missing', name: 'Missing item or blouse', re: /missing|empty (packet|parcel|box)|not (received|included)|blouse (not|missing)|less quantity|incomplete/i,
    fix: 'Make sure the blouse piece is in every parcel, and that Blouse and Included Components say exactly what is inside.' },
  { key: 'quality', name: 'Quality or fabric not as expected', re: /\b(quality|fabric|material|thin|transparent|see ?through|cheap|rough|poor)\b/i,
    fix: 'Describe the fabric truthfully (weight, feel, transparency), add a close-up photo of it, and don\'t write “pure silk” or “premium” unless true.' },
  { key: 'size', name: 'Length or size', re: /\b(size|length|short|small|big|fit|fitting)\b/i,
    fix: 'Write the saree and blouse lengths in the description and check Saree Length Size and Blouse Length Size.' },
  { key: 'notAsShown', name: 'Not like the photo or description', re: /not (as|like|same as) (shown|described|per|in)|different from (the )?(image|photo|picture|description)|image|photo|picture|description|expected/i,
    fix: 'Use real photos of the saree you ship, without heavy editing, and make the name and description match it.' },
  { key: 'mind', name: 'Didn\'t like it or changed mind', re: /(did ?n[o']?t|do ?n[o']?t|not) (like|want|need)|changed? (my )?mind|no longer|ordered by mistake|mistake|better price|cheaper|late/i,
    fix: 'Hard to stop fully: honest photos and a clear description of fabric, length and blouse lower it. Fast dispatch helps, as late parcels are returned more.' },
  { key: 'refused', name: 'Courier return: buyer refused the parcel', rto: true, re: /refus|reject|cancel(l)?ed by (customer|buyer)|customer (not interested|cancel)/i,
    fix: 'Refusals at the door are usually second thoughts on cash on delivery: ship the same or next day, and make the photos and price honest so the buyer still wants it on arrival.' },
  { key: 'unreachable', name: 'Courier return: buyer not reachable or wrong address', rto: true, re: /not (available|reachable|contactable|responding)|unreachable|door ?lock|address|pincode|out of (delivery )?area|no response|incomplete/i,
    fix: 'Little you can change in the listing: dispatch fast so the buyer is still waiting for it.' },
]
const OTHER = { key: 'other', name: 'Other or not given', fix: 'Read these returns one by one in the Supplier Panel.' }
const OTHER_RTO = { key: 'otherRto', name: 'Courier return: other', rto: true, fix: 'Ship the same or next day: slow parcels are refused or returned more often.' }

// Column finders, by header words.
// Checked in this order; a column gets the first kind it matches.
const COLS = {
  sku: /^(supplier |seller )?sku( id| code)?$|^sku/i,
  product: /^product( name| title)?$|product name|^catalog(ue)? name/i,
  status: /^(return )?status$|return status|reason for credit entry|^order status$/i,
  detail: /detail(ed)? (return )?reason|sub[- ]?reason|return comment|customer comment|^comments?$|reason detail/i,
  reason: /\breason\b/i,
  type: /^(return )?type( of return)?$|return type|courier return|rto ?\/ ?customer|^return category$/i,
  qty: /^(qty|quantity)$|return(ed)? (qty|quantity)/i,
  order: /sub ?order (no|number|id)|^order (no|number|id)$/i,
  date: /return (created|request|initiated)? ?date|^created date|^date$|order date/i,
  variation: /^(size|variation)$/i,
}

function findColumns(header) {
  const at = {}
  header.forEach((h, i) => {
    const t = str(h)
    if (!t) return
    for (const [k, re] of Object.entries(COLS)) if (at[k] === undefined && re.test(t)) { at[k] = i; break }
  })
  return at
}

/** The header row (the first of the top 15 rows with a SKU column and `need` columns) and its columns, or null. */
export function findHeader(rows, need = ['reason']) {
  for (let r = 0; r < Math.min(15, rows.length); r++) {
    const at = findColumns(rows[r] || [])
    if (at.sku !== undefined && need.every((k) => at[k] !== undefined)) return { row: r, at }
  }
  return null
}

const isRtoText = (t) => /\brto\b|courier|undeliver|not delivered|return to origin|refus/i.test(t)

/** The reason group for one return. */
export function groupOf(reason, detail = '', type = '') {
  const text = `${reason} ${detail}`
  const rto = isRtoText(type) || (!type && isRtoText(reason))
  const groups = REASON_GROUPS.filter((g) => !!g.rto === rto)
  return groups.find((g) => g.re.test(text)) || (rto ? OTHER_RTO : OTHER)
}

/**
 * Orders report → per SKU { orders, cancelled, rto, returned, delivered }. Meesho's orders report has one row per
 * sub-order with its state in "Reason for Credit Entry" (DELIVERED, RTO_COMPLETE, CANCELLED, RETURN…).
 */
export function readOrders(rows) {
  const head = findHeader(rows, ['status'])
  if (!head) return null
  const out = new Map()
  for (const line of rows.slice(head.row + 1)) {
    const sku = str(line[head.at.sku])
    if (!sku) continue
    const status = lower(line[head.at.status])
    const qty = Math.max(1, Number(line[head.at.qty]) || 1)
    const s = out.get(sku) || { orders: 0, cancelled: 0, rto: 0, returned: 0, delivered: 0 }
    s.orders += qty
    if (/cancel/.test(status)) s.cancelled += qty
    else if (/\brto|courier_return|return_to_origin/.test(status)) s.rto += qty
    else if (/return|exchange/.test(status)) s.returned += qty
    else if (/deliver/.test(status)) s.delivered += qty
    out.set(sku, s)
  }
  return out
}

/**
 * Analyses Meesho's returns report (rows of text, header included), with the orders report's rows when given.
 * Returns { error } when the report can't be read, otherwise
 *   { total, customer, rto, groups: [{ key, name, rto, count, share, fix, examples }],
 *     skus: [{ sku, product, returns, customer, rto, top: group, reasons: [{ name, count }], orders, returnRate, rtoRate, fix }],
 *     orders: { total, cancelled, rto, returned, delivered, returnRate, rtoRate, cancelRate } | null, actions: [text] }.
 */
export function analyseReturns(rows, orderRows = null) {
  const head = findHeader(rows || [])
  if (!head) return { error: 'This doesn\'t look like Meesho\'s returns report: no SKU and return reason columns were found in the first rows. In the Supplier Panel, open Returns, download the report for a date range, and pick that file.' }
  const { at } = head
  const groups = new Map()
  const skus = new Map()
  let total = 0
  let rtoCount = 0
  for (const line of rows.slice(head.row + 1)) {
    const sku = str(line[at.sku])
    const reason = str(line[at.reason])
    if (!sku && !reason) continue
    const detail = at.detail !== undefined ? str(line[at.detail]) : ''
    const type = at.type !== undefined ? str(line[at.type]) : ''
    const qty = at.qty !== undefined ? Math.max(1, Number(line[at.qty]) || 1) : 1
    const g = groupOf(reason, detail, type)
    total += qty
    if (g.rto) rtoCount += qty
    const gs = groups.get(g.key) || { ...g, count: 0, examples: [] }
    gs.count += qty
    const example = detail || reason
    if (example && gs.examples.length < 3 && !gs.examples.includes(example)) gs.examples.push(example)
    groups.set(g.key, gs)
    const key = sku || '(no SKU)'
    const s = skus.get(key) || { sku: key, product: '', returns: 0, customer: 0, rto: 0, byGroup: new Map() }
    s.product ||= at.product !== undefined ? str(line[at.product]) : ''
    s.returns += qty
    if (g.rto) s.rto += qty
    else s.customer += qty
    s.byGroup.set(g.key, (s.byGroup.get(g.key) || 0) + qty)
    skus.set(key, s)
  }
  if (!total) return { error: 'The returns report has no return rows under its header.' }

  const groupList = [...groups.values()].sort((a, b) => b.count - a.count).map(({ re, ...g }) => ({ ...g, share: pct(g.count, total) }))
  const byKey = new Map(groupList.map((g) => [g.key, g]))

  const orders = orderRows ? readOrders(orderRows) : null
  const skuList = [...skus.values()].map((s) => {
    const reasons = [...s.byGroup.entries()].sort((a, b) => b[1] - a[1]).map(([k, count]) => ({ name: byKey.get(k).name, key: k, count }))
    // The reason to act on: the biggest customer-return reason when there is one (those the listing can fix).
    const customerReasons = reasons.filter((r) => !byKey.get(r.key).rto)
    const top = byKey.get((customerReasons.find((r) => !['other', 'mind'].includes(r.key)) || customerReasons[0] || reasons[0]).key)
    const o = orders?.get(s.sku)
    const shipped = o ? o.orders - o.cancelled : 0
    return {
      sku: s.sku, product: s.product, returns: s.returns, customer: s.customer, rto: s.rto, top, reasons,
      orders: o ? o.orders : null,
      returnRate: o ? pct(o.returned || s.customer, shipped) : null,
      rtoRate: o ? pct(o.rto || s.rto, shipped) : null,
      fix: top.fix,
    }
  })
  // Without orders, the most returns first; with them, the highest return rate among SKUs with at least 5 orders.
  if (orders) skuList.sort((a, b) => ((b.orders ?? 0) >= 5) - ((a.orders ?? 0) >= 5) || (b.returnRate ?? 0) + (b.rtoRate ?? 0) - (a.returnRate ?? 0) - (a.rtoRate ?? 0) || b.returns - a.returns)
  else skuList.sort((a, b) => b.returns - a.returns)

  let orderTotals = null
  if (orders) {
    const t = [...orders.values()].reduce((m, s) => { for (const k of Object.keys(m)) m[k] += s[k]; return m }, { orders: 0, cancelled: 0, rto: 0, returned: 0, delivered: 0 })
    const shipped = t.orders - t.cancelled
    orderTotals = { total: t.orders, cancelled: t.cancelled, rto: t.rto, returned: t.returned, delivered: t.delivered,
      returnRate: pct(t.returned || total - rtoCount, shipped), rtoRate: pct(t.rto || rtoCount, shipped), cancelRate: pct(t.cancelled, t.orders) }
  }

  // What to do, most returns saved first.
  const actions = []
  const worst = skuList.filter((s) => s.customer > 0).slice(0, 5)
  for (const s of worst) actions.push(`${s.sku}${s.product ? ` (${s.product.slice(0, 60)})` : ''}: ${s.customer} customer return${s.customer === 1 ? '' : 's'}, mostly “${s.top.name.toLowerCase()}”. ${s.top.fix}`)
  const fixable = groupList.filter((g) => !g.rto && !['other', 'mind'].includes(g.key))
  if (fixable[0]) actions.push(`Across all sarees, “${fixable[0].name.toLowerCase()}” is the biggest fixable reason (${fixable[0].count} of ${total}). ${fixable[0].fix}`)
  if (rtoCount / total >= 0.3) actions.push(`${pct(rtoCount, total)}% of returns are courier returns (RTO): the buyer never took the parcel. Ship the same or next day, and keep the price and photos honest so buyers still want it on arrival.`)
  if (orderTotals?.cancelRate >= 3) actions.push(`${orderTotals.cancelRate}% of orders were cancelled. Keep inventory in the Supplier Panel true to what is on the shelf: supplier cancellations hurt every catalogue.`)
  return { total, customer: total - rtoCount, rto: rtoCount, groups: groupList, skus: skuList, orders: orderTotals, actions }
}

/** The analysis as plain text, to copy into notes or a chat. */
export function returnsText(a) {
  const lines = ['Meesho returns analysis', `${a.total} returns: ${a.customer} customer returns, ${a.rto} courier returns (RTO).`]
  if (a.orders) lines.push(`${a.orders.total} orders: return rate ${a.orders.returnRate ?? '–'}%, RTO rate ${a.orders.rtoRate ?? '–'}%, cancelled ${a.orders.cancelRate ?? '–'}%.`)
  lines.push('', 'Reasons:', ...a.groups.map((g) => `- ${g.name}: ${g.count} (${g.share}%)`))
  lines.push('', 'Sarees with the most returns:', ...a.skus.slice(0, 10).map((s) => `- ${s.sku}: ${s.returns} returns (${s.customer} customer, ${s.rto} RTO)${s.returnRate !== null ? `, ${s.returnRate}% returned` : ''}; mostly ${s.top.name.toLowerCase()}`))
  lines.push('', 'What to do first:', ...a.actions.map((x, k) => `${k + 1}. ${x}`))
  return lines.join('\n')
}
