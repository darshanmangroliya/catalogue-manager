import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Lock, Mail, User, ServerCrash, RefreshCw } from 'lucide-react'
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
    <div className="grid min-h-screen bg-slate-50 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="relative hidden bg-slate-900 lg:flex">
        <div className="flex flex-1 flex-col justify-between p-12 xl:p-16">
          <p className="font-bold tracking-tight text-2xl text-zari-200">Catalogue Manager</p>
          <div>
            <h2 className="max-w-[16ch] font-bold tracking-tight text-[3.25rem] leading-[1.05] text-white xl:text-[3.75rem]">
              Create a saree catalogue once. List it on every account.
            </h2>
            <div className="mt-8 max-w-md space-y-2 text-[17px] leading-relaxed text-slate-300">
              <p>Each Flipkart and Meesho seller account is checked for duplicates before you upload.</p>
              <p>Upload history, errors and retries stay in one place.</p>
            </div>
          </div>
          <p className="text-sm text-slate-500">Runs on your own computer. Your data stays here.</p>
        </div>
        <div className="zari-band w-4 shrink-0" aria-hidden="true" />
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm" noValidate>
          <p className="mb-10 font-bold tracking-tight text-2xl text-slate-900 lg:hidden">Catalogue Manager</p>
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
          <h1 className="page-title">{isSetup ? 'Create your owner account' : 'Sign in'}</h1>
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
