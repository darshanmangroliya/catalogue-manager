import ReactSelect from 'react-select'
import Select from './ui/Select.jsx'

// Flipkart takes several values in one cell, joined with "::" (e.g. "Casual::Wedding").
const SEP = '::'
const split = (v) => String(v || '').split(SEP).map((x) => x.trim()).filter(Boolean)

const multiStyles = (error) => ({
  control: (base, s) => ({
    ...base,
    minHeight: 38,
    borderRadius: 8,
    fontSize: 14,
    borderColor: error ? '#f87171' : s.isFocused ? '#6366f1' : '#cbd5e1',
    boxShadow: s.isFocused ? `0 0 0 2px ${error ? '#fee2e2' : '#e0e7ff'}` : 'none',
    '&:hover': { borderColor: error ? '#ef4444' : s.isFocused ? '#6366f1' : '#94a3b8' },
  }),
  placeholder: (base) => ({ ...base, color: '#94a3b8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }),
  indicatorSeparator: () => ({ display: 'none' }),
  multiValue: (base) => ({ ...base, backgroundColor: '#eef2ff', borderRadius: 6 }),
  multiValueLabel: (base) => ({ ...base, color: '#3730a3' }),
  menuPortal: (base) => ({ ...base, zIndex: 80 }),
  menu: (base) => ({ ...base, borderRadius: 10, overflow: 'hidden', fontSize: 14 }),
})

// One template field: a searchable dropdown when the platform gives a list of allowed values, else a text box.
// Fields that take several values (Flipkart "MULTI") let you pick more than one.
export default function FieldInput({ column, value, onChange, error, compact = false, placeholder }) {
  if (column.options?.length && column.multi) {
    const chosen = split(value)
    const all = [...chosen.filter((v) => !column.options.includes(v)), ...column.options]
    return (
      <ReactSelect
        isMulti
        classNamePrefix="rs"
        options={all.map((o) => ({ value: o, label: o }))}
        value={chosen.map((o) => ({ value: o, label: o }))}
        onChange={(list) => onChange((list || []).map((o) => o.value).join(SEP))}
        placeholder={compact ? 'Select one or more…' : `Choose ${column.header} (one or more)`}
        closeMenuOnSelect={false}
        menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
        menuPosition="fixed"
        styles={multiStyles(Boolean(error))}
      />
    )
  }
  if (column.options?.length) {
    return (
      <Select
        value={value || ''}
        onChange={onChange}
        options={value && !column.options.some((o) => (typeof o === 'object' ? o.value : o) === value) ? [value, ...column.options] : column.options}
        placeholder={compact ? 'Select…' : `Choose ${column.header}`}
        isClearable
        isSearchable
        error={Boolean(error)}
      />
    )
  }
  const long = /address|description|details|keywords/i.test(column.header)
  const hint = placeholder || (column.multi ? `Separate several with ${SEP}` : undefined)
  if (long && !compact) {
    return <textarea rows={2} className={`input ${error ? 'input-error' : ''}`} value={value || ''} placeholder={hint} maxLength={column.maxLength || undefined} onChange={(e) => onChange(e.target.value)} />
  }
  return <input className={`input ${error ? 'input-error' : ''}`} value={value || ''} placeholder={hint} maxLength={column.maxLength || undefined} onChange={(e) => onChange(e.target.value)} />
}
