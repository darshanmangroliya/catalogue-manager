import { createContext, useCallback, useContext, useState } from 'react'
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react'

const ToastContext = createContext(null)

const styles = {
  success: { icon: CheckCircle2, cls: 'text-green-600 bg-green-100' },
  error: { icon: XCircle, cls: 'text-red-600 bg-red-100' },
  warning: { icon: AlertTriangle, cls: 'text-amber-600 bg-amber-100' },
  info: { icon: Info, cls: 'text-indigo-600 bg-indigo-100' },
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const toast = useCallback(
    (message, type = 'success', title) => {
      const id = Math.random().toString(36).slice(2)
      setToasts((t) => [...t, { id, message, type, title }])
      setTimeout(() => dismiss(id), 4000)
    },
    [dismiss],
  )

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="fixed top-4 right-4 z-[100] flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-3">
        {toasts.map((t) => {
          const { icon: Icon, cls } = styles[t.type] || styles.info
          return (
            <div key={t.id} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${cls}`}><Icon className="h-4.5 w-4.5" /></span>
              <div className="min-w-0 flex-1 self-center text-sm text-slate-600">
                {t.title && <p className="font-semibold text-slate-900">{t.title}</p>}
                <p>{t.message}</p>
              </div>
              <button onClick={() => dismiss(t.id)} className="text-slate-400 hover:text-slate-600">
                <X className="h-4 w-4" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)
