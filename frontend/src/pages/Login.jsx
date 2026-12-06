import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Lock, Mail, ShieldCheck, User, ServerCrash, RefreshCw } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { apiError } from '../api/client.js'
import FullPageLoader from '../components/ui/FullPageLoader.jsx'

const EMAIL_RE = /^\S+@\S+\.\S+$/

export default function Login() {
  const { user, state, setupRequired, login, setup, refresh } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', remember: true })
  const [errors, setErrors] = useState({})
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState(false)

  if (state === 'loading') return <FullPageLoader />
  if (user) return <Navigate to="/dashboard" replace />

  const isSetup = setupRequired

  const validate = () => {
    const e = {}
    if (isSetup && !form.name.trim()) e.name = 'Your name is required'
    if (!form.email) e.email = 'Email is required'
    else if (!EMAIL_RE.test(form.email)) e.email = 'Enter a valid email address'
    if (!form.password) e.password = 'Password is required'
    else if (isSetup && form.password.length < 8) e.password = 'Password must be at least 8 characters'
    if (isSetup && form.password !== form.confirm) e.confirm = 'Passwords do not match'
    return e
  }

  const submit = async (ev) => {
    ev.preventDefault()
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length) return
    setLoading(true)
    try {
      if (isSetup) {
        await setup({ name: form.name, email: form.email, password: form.password })
        toast('Owner account created. You are signed in.', 'success')
      } else {
        await login({ email: form.email, password: form.password, remember: form.remember })
        toast('Welcome back!', 'success')
      }
      navigate('/dashboard')
    } catch (err) {
      const { message, fields } = apiError(err)
      if (fields) setErrors(fields)
      toast(message, 'error', isSetup ? 'Could not create account' : 'Sign-in failed')
      setLoading(false)
    }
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
        <p className="text-sm text-indigo-200">Your data stays on this computer</p>
        <div className="absolute -right-24 -bottom-24 h-80 w-80 rounded-full bg-white/10" />
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm" noValidate>
          {state === 'offline' && (
            <div className="mb-6 flex gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <ServerCrash className="h-5 w-5 shrink-0" />
              <div className="flex-1">
                <p className="font-medium">Cannot reach the backend</p>
                <p className="mt-0.5 text-xs">Start it with <code>npm run dev</code> in the project folder, and check that MongoDB is running.</p>
              </div>
              <button type="button" className="self-start text-red-700" onClick={refresh} title="Try again">
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          )}
          <h1 className="text-2xl font-semibold text-slate-900">{isSetup ? 'Create your owner account' : 'Sign in'}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {isSetup
              ? 'First time here. This account is stored only in your local database.'
              : 'Sign in with the owner account you created on first run.'}
          </p>

          <div className="mt-8 space-y-4">
            {isSetup && (
              <div>
                <label className="label">Your name</label>
                <div className="relative">
                  <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    className={`input pl-9 ${errors.name ? 'input-error' : ''}`}
                    placeholder="Store owner"
                    autoComplete="name"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
              </div>
            )}
            <div>
              <label className="label">Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  className={`input pl-9 ${errors.email ? 'input-error' : ''}`}
                  placeholder="you@example.com"
                  autoComplete="email"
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
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
                <button type="button" onClick={() => setShow(!show)} className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400">
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password}</p>}
            </div>
            {isSetup ? (
              <div>
                <label className="label">Confirm password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={show ? 'text' : 'password'}
                    className={`input pl-9 ${errors.confirm ? 'input-error' : ''}`}
                    placeholder="••••••••"
                    autoComplete="new-password"
                    value={form.confirm}
                    onChange={(e) => setForm({ ...form, confirm: e.target.value })}
                  />
                </div>
                {errors.confirm && <p className="mt-1 text-xs text-red-600">{errors.confirm}</p>}
              </div>
            ) : (
              <div className="flex items-center justify-between text-sm">
                <label className="flex items-center gap-2 text-slate-600">
                  <input
                    type="checkbox"
                    className="rounded border-slate-300"
                    checked={form.remember}
                    onChange={(e) => setForm({ ...form, remember: e.target.checked })}
                  />
                  Remember me for 7 days
                </label>
                <button
                  type="button"
                  className="font-medium text-indigo-600 hover:underline"
                  onClick={() => toast('Run "npm run reset-password" in the project folder to set a new password.', 'info', 'Forgot password')}
                >
                  Forgot password?
                </button>
              </div>
            )}
            <button className="btn-primary w-full py-2.5" disabled={loading || state === 'offline'}>
              {loading && <Spinner className="h-4 w-4 text-white" />}
              {isSetup ? (loading ? 'Creating account…' : 'Create account') : loading ? 'Signing in…' : 'Sign in'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
