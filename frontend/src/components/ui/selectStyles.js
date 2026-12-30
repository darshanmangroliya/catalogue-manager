// One look for every react-select dropdown, matching the text inputs in index.css.
const c = (name) => `var(--color-${name})`

export const selectStyles = (error = false) => ({
  control: (base, s) => {
    const edge = error ? c(s.isFocused ? 'red-500' : 'red-300') : c(s.isFocused ? 'indigo-500' : 'slate-300')
    return {
      ...base,
      minHeight: 40,
      borderRadius: 6,
      fontSize: 14,
      cursor: 'pointer',
      backgroundColor: s.isDisabled ? c('slate-50') : 'white',
      borderColor: edge,
      boxShadow: s.isFocused ? `0 0 0 2px ${c(error ? 'red-200' : 'indigo-200')}` : 'none',
      '&:hover': { borderColor: edge },
    }
  },
  valueContainer: (base) => ({ ...base, padding: '2px 10px' }),
  placeholder: (base) => ({ ...base, color: c('slate-500'), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }),
  singleValue: (base) => ({ ...base, color: c('slate-900') }),
  indicatorSeparator: () => ({ display: 'none' }),
  dropdownIndicator: (base) => ({ ...base, padding: '6px 10px 6px 6px', color: c('slate-400'), svg: { width: 18, height: 18 } }),
  clearIndicator: (base) => ({ ...base, padding: 6, color: c('slate-400'), svg: { width: 18, height: 18 } }),
  multiValue: (base) => ({ ...base, backgroundColor: 'white', border: `1px solid ${c('slate-300')}`, borderRadius: 6 }),
  multiValueLabel: (base) => ({ ...base, color: c('slate-700'), fontWeight: 500 }),
  multiValueRemove: (base) => ({ ...base, color: c('slate-400'), borderRadius: 5, '&:hover': { backgroundColor: c('slate-100'), color: c('slate-600') } }),
  menuPortal: (base) => ({ ...base, zIndex: 80 }),
  menu: (base) => ({ ...base, marginTop: 4, borderRadius: 8, overflow: 'hidden', fontSize: 14, border: `1px solid ${c('slate-200')}`, boxShadow: 'var(--shadow-lg)' }),
  menuList: (base) => ({ ...base, padding: 4 }),
  option: (base, s) => ({
    ...base,
    cursor: 'pointer',
    borderRadius: 6,
    padding: '8px 10px',
    fontWeight: s.isSelected ? 600 : 500,
    backgroundColor: s.isSelected ? c('indigo-50') : s.isFocused ? c('slate-100') : 'white',
    color: s.isSelected ? c('indigo-700') : c('slate-700'),
    ':active': { backgroundColor: c('slate-100') },
  }),
})
