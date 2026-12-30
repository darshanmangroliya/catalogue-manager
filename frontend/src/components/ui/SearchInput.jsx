import { Search, X } from 'lucide-react'

export default function SearchInput({ value, onChange, placeholder = 'Search…', className = '', label }) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input className="input px-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label || placeholder} />
      {value && (
        <button type="button" className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded p-1.5 text-slate-400 hover:text-slate-700" onClick={() => onChange('')} aria-label="Clear the search">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
