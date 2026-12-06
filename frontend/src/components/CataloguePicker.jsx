import AsyncSelect from 'react-select/async'
import { cataloguesApi } from '../api/catalogues.js'

// Searchable catalogue dropdown that asks the API as you type (code, name or SKU).
export const toCatalogueOption = (c) => ({ value: c.id, label: `${c.catalogueCode} · ${c.product?.name} (${c.product?.sku})`, catalogue: c })

const load = async (q) => {
  const res = await cataloguesApi.list({ q: q || undefined, limit: 30, sort: 'updated' })
  return res.catalogues.map(toCatalogueOption)
}

export default function CataloguePicker({ value, onChange, isMulti = false, placeholder = 'Search catalogue, name or SKU…' }) {
  return (
    <AsyncSelect
      classNamePrefix="rs"
      cacheOptions
      defaultOptions
      loadOptions={load}
      value={value}
      onChange={onChange}
      isMulti={isMulti}
      placeholder={placeholder}
      noOptionsMessage={({ inputValue }) => (inputValue ? 'No catalogue matches' : 'No catalogues yet')}
      menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
      menuPosition="fixed"
      styles={{
        control: (base, s) => ({ ...base, minHeight: 38, borderRadius: 8, fontSize: 14, borderColor: s.isFocused ? '#6366f1' : '#cbd5e1', boxShadow: s.isFocused ? '0 0 0 2px #e0e7ff' : 'none' }),
        menuPortal: (base) => ({ ...base, zIndex: 80 }),
        menu: (base) => ({ ...base, fontSize: 14 }),
        indicatorSeparator: () => ({ display: 'none' }),
      }}
    />
  )
}
