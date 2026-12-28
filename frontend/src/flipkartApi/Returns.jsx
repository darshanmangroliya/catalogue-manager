import Badge from '../components/ui/Badge.jsx'
import { formatDate } from '../utils/format.js'
import { flipkartApi } from './api.js'
import LivePage, { words } from './livePages.jsx'

// Flipkart's word -> [what to show, whose Badge colour]
const STATUS = { CREATED: ['Open', 'Processing'], COMPLETED: ['Completed', 'active'], CANCELLED: ['Cancelled', 'inactive'] }
const SOURCE = { buyer: 'Buyer return', courier: 'Courier return' }

const time = (iso) => new Date(iso || 0).getTime() || 0
const newestFirst = (a, b) => time(b.returnedAt) - time(a.returnedAt)
const rowsOf = (answer) => answer.returns
const note = (answer) => (answer.skusMissing ? "Flipkart didn't send the SKU of every return. Those show a dash." : null)

function ReturnRow({ row }) {
  const [label, tone] = STATUS[row.status?.toUpperCase()] || [words(row.status) || '—', 'inactive']
  return (
    <tr className="border-t border-slate-100 hover:bg-slate-50">
      <td className="td font-mono text-xs">{row.orderId || '—'}</td>
      <td className="td whitespace-nowrap">{formatDate(row.returnedAt)}</td>
      <td className="td font-medium break-words text-slate-900">{row.sku || '—'}</td>
      <td className="td text-right tabular-nums">{row.quantity ?? '—'}</td>
      <td className="td">
        <p className="font-medium text-slate-700">{SOURCE[row.source]}</p>
        <p className="text-xs text-slate-500">{[words(row.reason), words(row.detail)].filter(Boolean).join(': ')}</p>
      </td>
      <td className="td">
        <p className="font-mono text-xs">{row.trackingId || '—'}</p>
        {row.courier && <p className="text-xs text-slate-500">{row.courier}</p>}
      </td>
      <td className="td">
        <Badge status={tone}>{label}</Badge>
        {row.shipmentStatus && <p className="mt-1 text-xs text-slate-500">{words(row.shipmentStatus)}</p>}
      </td>
    </tr>
  )
}

const VIEWS = Object.fromEntries(
  [['all', 'All returns'], ['buyer', 'Buyer returns'], ['courier', 'Courier returns']].map(([show, label]) => [show, { label, dates: 'Returned' }]),
)
const COLUMNS = [{ name: 'Order ID' }, { name: 'Returned' }, { name: 'Seller SKU' }, { name: 'Qty', right: true }, { name: 'Type and reason' }, { name: 'Tracking ID' }, { name: 'Status' }]

export default function Returns({ connections }) {
  return (
    <LivePage
      connections={connections}
      noun="returns"
      views={VIEWS}
      search={flipkartApi.searchReturns}
      rowsOf={rowsOf}
      order={newestFirst}
      note={note}
      columns={COLUMNS}
      Row={ReturnRow}
      intro="Handle returns in Seller Hub as before."
    />
  )
}
