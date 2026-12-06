import ReactSelect from 'react-select'

// Shared dropdown built on react-select, styled to match the Tailwind inputs.
// Usage: <Select value="Silk" onChange={(v) => ...} options={['Silk', 'Cotton']} />
// options can be strings or { value, label }. value/onChange use the plain value ('' when cleared).
const toOption = (o) => (typeof o === 'object' ? o : { value: o, label: String(o) })

export default function Select({
  value,
  onChange,
  options = [],
  placeholder = 'Select…',
  isClearable = false,
  isDisabled = false,
  isSearchable,
  error = false,
  className = '',
  ...rest
}) {
  const opts = options.map(toOption)
  const selected = opts.find((o) => o.value === value) || null

  return (
    <ReactSelect
      className={className}
      classNamePrefix="rs"
      options={opts}
      value={selected}
      onChange={(o) => onChange(o ? o.value : '')}
      placeholder={placeholder}
      isClearable={isClearable}
      isDisabled={isDisabled}
      isSearchable={isSearchable ?? opts.length > 6}
      menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
      menuPosition="fixed"
      styles={{
        control: (base, s) => ({
          ...base,
          minHeight: 38,
          borderRadius: 8,
          fontSize: 14,
          backgroundColor: s.isDisabled ? '#f8fafc' : '#fff',
          borderColor: error ? '#f87171' : s.isFocused ? '#6366f1' : '#cbd5e1',
          boxShadow: s.isFocused ? `0 0 0 2px ${error ? '#fee2e2' : '#e0e7ff'}` : 'none',
          '&:hover': { borderColor: error ? '#ef4444' : s.isFocused ? '#6366f1' : '#94a3b8' },
        }),
        valueContainer: (base) => ({ ...base, padding: '0 10px' }),
        placeholder: (base) => ({ ...base, color: '#94a3b8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }),
        singleValue: (base) => ({ ...base, color: '#1e293b' }),
        indicatorSeparator: () => ({ display: 'none' }),
        dropdownIndicator: (base) => ({ ...base, padding: 6, color: '#94a3b8' }),
        clearIndicator: (base) => ({ ...base, padding: 6, color: '#94a3b8' }),
        menuPortal: (base) => ({ ...base, zIndex: 80 }),
        menu: (base) => ({ ...base, borderRadius: 10, overflow: 'hidden', fontSize: 14, boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.15)', border: '1px solid #e2e8f0' }),
        option: (base, s) => ({
          ...base,
          cursor: 'pointer',
          backgroundColor: s.isSelected ? '#4f46e5' : s.isFocused ? '#eef2ff' : '#fff',
          color: s.isSelected ? '#fff' : '#334155',
          ':active': { backgroundColor: '#e0e7ff' },
        }),
      }}
      {...rest}
    />
  )
}
