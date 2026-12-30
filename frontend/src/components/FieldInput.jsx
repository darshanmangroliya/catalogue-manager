import ReactSelect from 'react-select'
import Select from './ui/Select.jsx'
import { selectStyles } from './ui/selectStyles.js'

// Flipkart takes several values in one cell, joined with "::" (e.g. "Casual::Wedding").
const SEP = '::'
const split = (v) => String(v || '').split(SEP).map((x) => x.trim()).filter(Boolean)

// One template field: a searchable dropdown when the platform gives a list of allowed values, else a text box.
// Fields that take several values (Flipkart "MULTI") let you pick more than one.
export default function FieldInput({ column, value, onChange, error, compact = false, placeholder, id }) {
  if (column.options?.length && column.multi) {
    const chosen = split(value)
    const all = [...chosen.filter((v) => !column.options.includes(v)), ...column.options]
    return (
      <ReactSelect
        isMulti
        inputId={id}
        classNamePrefix="rs"
        options={all.map((o) => ({ value: o, label: o }))}
        value={chosen.map((o) => ({ value: o, label: o }))}
        onChange={(list) => onChange((list || []).map((o) => o.value).join(SEP))}
        placeholder={compact ? 'Select one or more…' : `Choose ${column.header} (one or more)`}
        closeMenuOnSelect={false}
        menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
        menuPosition="fixed"
        styles={selectStyles(Boolean(error))}
      />
    )
  }
  if (column.options?.length) {
    return (
      <Select
        id={id}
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
    return <textarea id={id} aria-invalid={error ? true : undefined} rows={2} className={`input ${error ? 'input-error' : ''}`} value={value || ''} placeholder={hint} maxLength={column.maxLength || undefined} onChange={(e) => onChange(e.target.value)} />
  }
  return <input id={id} aria-invalid={error ? true : undefined} className={`input ${error ? 'input-error' : ''}`} value={value || ''} placeholder={hint} maxLength={column.maxLength || undefined} onChange={(e) => onChange(e.target.value)} />
}
