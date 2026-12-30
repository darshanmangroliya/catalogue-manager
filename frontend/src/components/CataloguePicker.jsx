import AsyncSelect from 'react-select/async'
import { selectStyles } from './ui/selectStyles.js'
import { cataloguesApi } from '../api/catalogues.js'

// Searchable catalogue dropdown that asks the API as you type (code, name or SKU).
export const toCatalogueOption = (c) => ({ value: c.id, label: `${c.catalogueCode} · ${c.product?.name} (${c.product?.sku})`, catalogue: c })

const load = async (q) => {
  const res = await cataloguesApi.list({ q: q || undefined, limit: 30, sort: 'updated' })
  return res.catalogues.map(toCatalogueOption)
}

export default function CataloguePicker({ value, onChange, isMulti = false, placeholder = 'Search catalogue, name or SKU…', id }) {
  return (
    <AsyncSelect
      classNamePrefix="rs"
      inputId={id}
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
      styles={selectStyles()}
    />
  )
}
