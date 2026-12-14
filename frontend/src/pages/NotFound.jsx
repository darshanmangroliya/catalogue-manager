import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="card p-12 text-center">
      <p className="font-bold tracking-tight text-6xl text-slate-900">404</p>
      <p className="mt-2 text-slate-600">This page doesn&apos;t exist. Check the address, or go back to the dashboard.</p>
      <Link to="/dashboard" className="btn-primary mt-6">Back to dashboard</Link>
    </div>
  )
}
