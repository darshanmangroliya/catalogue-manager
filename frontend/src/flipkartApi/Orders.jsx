import Badge from '../components/ui/Badge.jsx'
import { formatDateTime, formatINR } from '../utils/format.js'
import { flipkartApi } from './api.js'
import LivePage, { dayInIndia, words } from './livePages.jsx'

// Flipkart's word -> [what to show, whose Badge colour]
const STATUS = {
  APPROVED: ['New', 'Processing'],
  PACKING_IN_PROGRESS: ['Packing', 'Processing'],
  PACKED: ['Packed', 'Ready'],
  FORM_FAILED: ['Form failed', 'error'],
  READY_TO_DISPATCH: ['Ready to dispatch', 'Ready'],
  PICKUP_COMPLETE: ['Picked up', 'Processing'],
  SHIPPED: ['Shipped', 'Processing'],
  DELIVERED: ['Delivered', 'active'],
  CANCELLED: ['Cancelled', 'error'],
  RETURN_REQUESTED: ['Return requested', 'archived'],
  RETURNED: ['Returned', 'archived'],
}
const CANCELLED_BY = { buyer: 'Buyer', seller: 'You', flipkart: 'Flipkart' }

const time = (iso) => new Date(iso || 0).getTime() || 0
const newestFirst = (a, b) => time(b.orderedAt) - time(a.orderedAt)
const dispatchFirst = (a, b) => (time(a.dispatchBy) || Infinity) - (time(b.dispatchBy) || Infinity) || 0
const rowsOf = (answer) => answer.orders

function DispatchBy({ iso }) {
  const late = time(iso) && time(iso) < Date.now()
  return (
    <>
      {formatDateTime(iso)}{' '}
      {late ? <Badge status="error">Late</Badge> : iso && dayInIndia(iso) === dayInIndia() && <Badge status="archived">Today</Badge>}
    </>
  )
}

function CancelledBy({ row }) {
  return (
    <>
      <p className="font-medium text-slate-700">{CANCELLED_BY[row.cancelledBy] || '—'}</p>
      {row.reason && <p className="text-xs text-slate-500">{words(row.reason)}</p>}
    </>
  )
}

function OrderRow({ row, children }) {
  const [label, tone] = STATUS[row.status] || [words(row.status) || '—', 'inactive']
  return (
    <tr className="border-t border-slate-100 hover:bg-slate-50">
      <td className="td font-mono text-xs">{row.orderId || '—'}</td>
      <td className="td whitespace-nowrap">{formatDateTime(row.orderedAt)}</td>
      <td className="td font-medium break-words text-slate-900">{row.sku || '—'}</td>
      <td className="td text-right tabular-nums">{row.quantity ?? '—'}</td>
      <td className="td text-right tabular-nums">{row.price != null ? formatINR(row.price) : '—'}</td>
      {children}
      <td className="td"><Badge status={tone}>{label}</Badge></td>
    </tr>
  )
}
const OpenRow = ({ row }) => <OrderRow row={row}><td className="td whitespace-nowrap"><DispatchBy iso={row.dispatchBy} /></td></OrderRow>
const CancelledRow = ({ row }) => <OrderRow row={row}><td className="td"><CancelledBy row={row} /></td></OrderRow>

const columns = (extra) => [{ name: 'Order ID' }, { name: 'Ordered' }, { name: 'Seller SKU' }, { name: 'Qty', right: true }, { name: 'Price', right: true }, ...(extra ? [{ name: extra }] : []), { name: 'Status' }]
const VIEWS = {
  open: { label: 'To dispatch', columns: columns('Dispatch by'), Row: OpenRow, order: dispatchFirst },
  sent: { label: 'Shipped and delivered', dates: 'Ordered', columns: columns(), Row: OrderRow, order: newestFirst },
  cancelled: { label: 'Cancelled', dates: 'Cancelled', columns: columns('Cancelled by'), Row: CancelledRow, order: newestFirst },
}

export default function Orders({ connections }) {
  return <LivePage connections={connections} noun="orders" views={VIEWS} search={flipkartApi.searchOrders} rowsOf={rowsOf} intro="Pack and dispatch in Seller Hub as before." />
}
