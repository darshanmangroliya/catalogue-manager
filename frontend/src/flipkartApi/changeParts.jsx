import { ArrowRight } from 'lucide-react'
import Badge from '../components/ui/Badge.jsx'
import { formatINR } from '../utils/format.js'

export const FIELDS = [['mrp', 'MRP'], ['sellingPrice', 'Selling price'], ['stock', 'Stock']]
export const FIELD_NAMES = Object.fromEntries(FIELDS)

export const showValue = (field, value) => (value == null ? '—' : field === 'stock' ? value : formatINR(value))

export function OldAndNew({ field, from, to }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
      <span className="text-slate-500">{showValue(field, from)}</span>
      <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-label="to" />
      <b className="text-slate-900">{showValue(field, to)}</b>
    </span>
  )
}

// Result from the server -> Badge colour, and the word shown
const RESULTS = {
  updated: ['active', 'Updated'],
  accepted: ['archived', 'Accepted, not shown yet'],
  skipped: ['archived', 'Skipped'],
  failed: ['error', 'Not changed'],
  unknown: ['archived', 'Check in Seller Hub'],
  pending: ['inactive', 'Sending'],
}
export function ResultBadge({ result }) {
  const [status, word] = RESULTS[result] || ['inactive', result]
  return <Badge status={status}>{word}</Badge>
}
