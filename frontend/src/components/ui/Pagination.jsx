import { ChevronLeft, ChevronRight } from 'lucide-react'

export default function Pagination({ page, limit, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / limit))
  const from = total === 0 ? 0 : (page - 1) * limit + 1
  const to = Math.min(total, page * limit)
  return (
    <div className="flex items-center gap-2">
      <span>
        {from}–{to} of {total}
      </span>
      <button className="btn-ghost px-1.5 py-1" disabled={page <= 1} onClick={() => onPage(page - 1)} title="Previous page">
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="text-xs">
        Page {page} of {pages}
      </span>
      <button className="btn-ghost px-1.5 py-1" disabled={page >= pages} onClick={() => onPage(page + 1)} title="Next page">
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  )
}
