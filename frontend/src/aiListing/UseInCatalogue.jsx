import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import Spinner from '../components/ui/Spinner.jsx'
import { SelectCard, StepSection } from '../components/wizard/parts.jsx'
import { transferIssues } from './toDraft.js'

/** Pick one marketplace and account, then hand the text to New Catalogue as a new draft. */
export default function UseInCatalogue({ content, photos, marketplace, account, accounts, template, transfers, warnings, busy, onMarketplace, onAccount, onUse }) {
  const issues = transferIssues({ content, photos, marketplace, account, template })
  const list = accounts.filter((a) => a.status === 'active' && a.marketplace === marketplace)
  // Warnings on the texts that really go into this marketplace's file.
  const sent = marketplace === 'Meesho' ? ['meesho.productName', 'meesho.description'] : ['flipkart.description', 'flipkart.keyFeatures', 'flipkart.searchKeywords']
  const open = warnings.filter((w) => sent.includes(w.path)).length
  return (
    <StepSection title="Use in Catalogue" hint="Makes a new draft on New Catalogue with this text and these photos. You then add the category, SKU, price and other details there. For both marketplaces, press the button once for each.">
      <div className="grid gap-3 sm:grid-cols-2">
        {['Meesho', 'Flipkart'].map((m) => (
          <SelectCard key={m} title={m} label={m} selected={marketplace === m} onClick={() => onMarketplace(m)}
            subtitle={m === 'Meesho' ? 'Fills the product name, description and photos' : 'Fills the description, key features, search keywords and photos'} />
        ))}
      </div>
      {marketplace && (
        <div className="mt-4">
          <p className="label">{marketplace} seller account</p>
          {list.length
            ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((a) => <SelectCard key={a.id} title={a.storeName} label={a.storeName} subtitle={`Seller ID ${a.sellerId}`} selected={account?.id === a.id} onClick={() => onAccount(a)} />)}</div>
            : <p className="text-sm text-slate-500">No active {marketplace} account. <Link className="text-indigo-600 hover:underline" to="/accounts">Add one in Seller Accounts</Link>.</p>}
        </div>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className="btn-primary" disabled={issues.length > 0 || busy} onClick={onUse}>
          {busy ? <Spinner className="h-4 w-4 text-white" /> : <ArrowRight className="h-4 w-4" />} Use in Catalogue
        </button>
        {issues.length > 0 ? <p className="text-sm text-slate-600">{issues.join(' ')}</p>
          : open > 0 && <p className="text-sm text-amber-800">{open} warning{open === 1 ? '' : 's'} above {open === 1 ? 'is' : 'are'} about text that goes into the {marketplace} file. Check {open === 1 ? 'it' : 'them'} first.</p>}
      </div>
      {transfers.length > 0 && (
        <p className="mt-3 text-sm text-slate-500">
          Already used: {transfers.map((t) => `${t.marketplace}, ${accounts.find((a) => a.id === t.accountId)?.storeName || 'an account that was removed'} (${new Date(t.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})`).join('; ')}. Pressing again makes another draft.
        </p>
      )}
    </StepSection>
  )
}
