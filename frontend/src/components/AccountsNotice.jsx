import { Link } from 'react-router-dom'
import { Store, RefreshCw } from 'lucide-react'
import Spinner from './ui/Spinner.jsx'
import { useApp } from '../context/AppContext.jsx'
import { apiError } from '../api/client.js'

// Shown where you pick seller accounts, when there are none to pick: still loading, failed to load,
// no accounts added yet, or every account is inactive. Renders nothing when active accounts exist.
export default function AccountsNotice({ marketplaces }) {
  const { accounts, accountsLoading, accountsError, reloadAccounts } = useApp()
  const relevant = marketplaces ? accounts.filter((a) => marketplaces.includes(a.marketplace)) : accounts
  const active = relevant.filter((a) => a.status === 'active')
  if (active.length) return null

  if (accountsLoading && !accounts.length) {
    return <p className="flex items-center gap-2 text-sm text-slate-500"><Spinner className="h-4 w-4 text-slate-400" /> Loading seller accounts…</p>
  }
  if (accountsError) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
        <p>Could not load seller accounts: {apiError(accountsError).message}</p>
        <button className="btn-secondary mt-2 text-xs" onClick={reloadAccounts}><RefreshCw className="h-3.5 w-3.5" /> Try again</button>
      </div>
    )
  }
  const which = marketplaces?.length === 1 ? `${marketplaces[0]} ` : ''
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      <p className="font-medium">
        {relevant.length === 0 ? `No ${which}seller accounts added yet.` : `All your ${which}seller accounts are inactive.`}
      </p>
      <p className="mt-0.5 text-xs">
        {relevant.length === 0
          ? 'Duplicates are checked per account, so add your Flipkart and Meesho accounts first.'
          : 'Inactive accounts are never checked or uploaded to. Activate the ones you use.'}
      </p>
      <Link to="/accounts" className="btn-secondary mt-2 text-xs"><Store className="h-3.5 w-3.5" /> Open Seller Accounts</Link>
    </div>
  )
}
