import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { sleep } from '../utils/format.js'

export default function Login() {
  const { user, login } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const [form, setForm] = useState({ email: '', password: '', remember: true })
  const [errors, setErrors] = useState({})
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState(false)

  if (user) return <Navigate to="/dashboard" replace />

  const validate = () => {
    const e = {}
    if (!form.email) e.email = 'Email is required'
    else if (!/^\S+@\S+\.\S+$/.test(form.email)) e.email = 'Enter a valid email address'
    if (!form.password) e.password = 'Password is required'
    else if (form.password.length < 6) e.password = 'Password must be at least 6 characters'
    return e
  }

  const submit = async (ev) => {
    ev.preventDefault()
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length) return
    setLoading(true)
    await sleep(900)
    if (form.password === 'wrongpass') {
      setLoading(false)
      toast('Invalid email or password.', 'error', 'Login failed')
      return
    }
    login(form.email)
    toast('Welcome back!', 'success')
    navigate('/dashboard')
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-indigo-700 via-indigo-600 to-fuchsia-600 p-12 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/15 font-bold">CM</div>
          <span className="text-lg font-semibold">Catalogue Manager</span>
        </div>
        <div>
          <h2 className="text-3xl leading-tight font-semibold">
            Create a saree catalogue once.
            <br />
            List it on every Flipkart and Meesho account.
          </h2>
          <ul className="mt-6 space-y-3 text-indigo-100">
            <li className="flex gap-2"><ShieldCheck className="h-5 w-5" /> Duplicate check for each account before every upload</li>
            <li className="flex gap-2"><ShieldCheck className="h-5 w-5" /> Upload history, errors and retries in one place</li>
            <li className="flex gap-2"><ShieldCheck className="h-5 w-5" /> Runs on your own computer, free</li>
          </ul>
        </div>
        <p className="text-sm text-indigo-200">Phase 1 mockup · sample data</p>
        <div className="absolute -right-24 -bottom-24 h-80 w-80 rounded-full bg-white/10" />
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm" noValidate>
          <h1 className="text-2xl font-semibold text-slate-900">Sign in</h1>
          <p className="mt-1 text-sm text-slate-500">Use any email and a password of 6+ characters.</p>

          <div className="mt-8 space-y-4">
            <div>
              <label className="label">Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  className={`input pl-9 ${errors.email ? 'input-error' : ''}`}
                  placeholder="you@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
            </div>
            <div>
              <label className="label">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={show ? 'text' : 'password'}
                  className={`input px-9 ${errors.password ? 'input-error' : ''}`}
                  placeholder="••••••••"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
                <button type="button" onClick={() => setShow(!show)} className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400">
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password}</p>}
            </div>
            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2 text-slate-600">
                <input
                  type="checkbox"
                  className="rounded border-slate-300"
                  checked={form.remember}
                  onChange={(e) => setForm({ ...form, remember: e.target.checked })}
                />
                Remember me
              </label>
              <button type="button" className="font-medium text-indigo-600 hover:underline" onClick={() => toast('Password reset will be a local admin reset in Phase 2.', 'info')}>
                Forgot password?
              </button>
            </div>
            <button className="btn-primary w-full py-2.5" disabled={loading}>
              {loading && <Spinner className="h-4 w-4 text-white" />}
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
            <button
              type="button"
              className="btn-secondary w-full"
              onClick={() => setForm({ ...form, email: 'owner@example.com', password: 'demo1234' })}
            >
              Fill demo credentials
            </button>
            <p className="text-center text-xs text-slate-400">Tip: password “wrongpass” shows the error state.</p>
          </div>
        </form>
      </div>
    </div>
  )
}
