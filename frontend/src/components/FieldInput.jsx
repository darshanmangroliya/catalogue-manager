import Select from './ui/Select.jsx'

// One template field: a searchable dropdown when the platform gives a list of allowed values, else a text box.
export default function FieldInput({ column, value, onChange, error, compact = false }) {
  if (column.options?.length) {
    return (
      <Select
        value={value || ''}
        onChange={onChange}
        options={value && !column.options.includes(value) ? [value, ...column.options] : column.options}
        placeholder={compact ? 'Select…' : `Choose ${column.header}`}
        isClearable
        isSearchable
        error={Boolean(error)}
      />
    )
  }
  const long = /address|description/i.test(column.header)
  if (long && !compact) {
    return <textarea rows={2} className={`input ${error ? 'input-error' : ''}`} value={value || ''} onChange={(e) => onChange(e.target.value)} />
  }
  return <input className={`input ${error ? 'input-error' : ''}`} value={value || ''} onChange={(e) => onChange(e.target.value)} />
}
