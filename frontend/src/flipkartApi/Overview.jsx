import { Link } from 'react-router-dom'
import { formatDate } from '../utils/format.js'
import ConnectionStatus from './ConnectionStatus.jsx'

export default function Overview({ connections, hourlyLimit }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {connections.map((c) => (
        <section key={c.accountId} className="card p-5" aria-label={c.label}>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">{c.label}</h2>
            <ConnectionStatus status={c.status} />
          </div>
          {c.message && <p className="mt-2 text-sm text-red-700">{c.message}</p>}
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Connection valid until</dt>
              <dd className="text-slate-700">{formatDate(c.tokenExpiresAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Requests in the last hour</dt>
              <dd className="text-slate-700 tabular-nums">{c.requestsLastHour} of {hourlyLimit}</dd>
            </div>
          </dl>
          {c.status === 'connected' && <Link to={`/flipkart-api/listings?account=${c.accountId}`} className="btn-secondary mt-4">See the listings</Link>}
          {c.status !== 'connected' && <Link to="/flipkart-api/connections" className="btn-secondary mt-4">Set up the connection</Link>}
        </section>
      ))}
    </div>
  )
}
