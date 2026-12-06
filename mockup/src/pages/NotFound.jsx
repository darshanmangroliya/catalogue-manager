import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="card p-12 text-center">
      <p className="text-5xl font-bold text-indigo-600">404</p>
      <p className="mt-2 text-slate-600">This page doesn&apos;t exist in the mockup.</p>
      <Link to="/dashboard" className="btn-primary mt-6">Back to dashboard</Link>
    </div>
  )
}
