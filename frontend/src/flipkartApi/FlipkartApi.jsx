import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import PageHeader from '../components/ui/PageHeader.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import NotFound from '../pages/NotFound.jsx'
import { apiError } from '../api/client.js'
import { flipkartApi } from './api.js'
import Overview from './Overview.jsx'
import Connections from './Connections.jsx'
import Listings from './Listings.jsx'
import Orders from './Orders.jsx'
import Returns from './Returns.jsx'
import History from './History.jsx'

const TABS = [
  { to: '/flipkart-api', label: 'Dashboard', end: true },
  { to: '/flipkart-api/listings', label: 'Listings' },
  { to: '/flipkart-api/orders', label: 'Orders' },
  { to: '/flipkart-api/returns', label: 'Returns' },
  { to: '/flipkart-api/history', label: 'Change history' },
  { to: '/flipkart-api/connections', label: 'Connections' },
]

// The Flipkart API module: every page under /flipkart-api. The Excel workflow doesn't use any of it.
export default function FlipkartApi() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      setData(await flipkartApi.connections())
    } catch (err) {
      setError(apiError(err).message)
    }
  }, [])
  // Again on every tab, so the state and the number of requests are up to date.
  const { pathname } = useLocation()
  useEffect(() => { load() }, [load, pathname])

  let body
  if (error) {
    body = (
      <div className="card p-5 text-sm text-red-700" role="alert">
        <p>{error}</p>
        <button className="btn-secondary mt-3" onClick={load}>Try again</button>
      </div>
    )
  } else if (!data) {
    body = <div className="flex justify-center py-20"><Spinner className="h-6 w-6 text-indigo-600" /></div>
  } else if (!data.connections.length) {
    body = (
      <div className="card">
        <EmptyState title="No Flipkart accounts yet" message="Add your Flipkart store on Seller Accounts first." action={<Link to="/accounts" className="btn-primary">Seller Accounts</Link>} />
      </div>
    )
  } else {
    body = (
      <Routes>
        <Route index element={<Overview {...data} />} />
        <Route path="listings" element={<Listings {...data} reload={load} />} />
        <Route path="orders" element={<Orders {...data} />} />
        <Route path="returns" element={<Returns {...data} />} />
        <Route path="history" element={<History />} />
        <Route path="connections" element={<Connections {...data} reload={load} />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    )
  }

  return (
    <>
      <PageHeader title="Flipkart API" subtitle="Connect your Flipkart stores directly. Your Excel files and uploads work as before." />
      <nav className="mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200" aria-label="Flipkart API">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) => `-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold whitespace-nowrap ${isActive ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
      {body}
    </>
  )
}
