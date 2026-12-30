import ReactSelect from 'react-select'
import { selectStyles } from './selectStyles.js'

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
  id, // of the text box inside, so a <label htmlFor> reaches it
  ...rest
}) {
  const opts = options.map(toOption)
  const selected = opts.find((o) => o.value === value) || null

  return (
    <ReactSelect
      className={className}
      classNamePrefix="rs"
      inputId={id}
      options={opts}
      value={selected}
      onChange={(o) => onChange(o ? o.value : '')}
      placeholder={placeholder}
      isClearable={isClearable}
      isDisabled={isDisabled}
      isSearchable={isSearchable ?? opts.length > 6}
      menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
      menuPosition="fixed"
      styles={selectStyles(error)}
      {...rest}
    />
  )
}
