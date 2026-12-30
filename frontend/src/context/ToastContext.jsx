import { createContext, useCallback, useContext, useState } from 'react'
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react'

const ToastContext = createContext(null)

const styles = {
  success: { icon: CheckCircle2, cls: 'text-green-600' },
  error: { icon: XCircle, cls: 'text-red-600' },
  warning: { icon: AlertTriangle, cls: 'text-amber-600' },
  info: { icon: Info, cls: 'text-indigo-600' },
}
// An error stays until it is closed, so it can be read and acted on. Other messages leave by themselves.
const STAY = { error: 0, warning: 8000 }
const MOST = 4

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const toast = useCallback(
    (message, type = 'success', title) => {
      const id = Math.random().toString(36).slice(2)
      // The same message again replaces the first, and only the newest few stay on screen.
      setToasts((t) => [...t.filter((x) => x.message !== message || x.type !== type), { id, message, type, title }].slice(-MOST))
      const stay = STAY[type] ?? 5000
      if (stay) setTimeout(() => dismiss(id), stay)
    },
    [dismiss],
  )

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="fixed top-3 right-3 z-[100] flex w-[23rem] max-w-[calc(100vw-1.5rem)] flex-col gap-2">
        {toasts.map((t) => {
          const { icon: Icon, cls } = styles[t.type] || styles.info
          return (
            <div key={t.id} role={t.type === 'error' ? 'alert' : 'status'} className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white py-3 pr-2 pl-3.5 shadow-lg">
              <Icon className={`mt-0.5 h-4.5 w-4.5 shrink-0 ${cls}`} />
              <div className="max-h-60 min-w-0 flex-1 overflow-y-auto text-sm break-words text-slate-700">
                {t.title && <p className="font-semibold text-slate-900">{t.title}</p>}
                <p>{t.message}</p>
              </div>
              <button type="button" onClick={() => dismiss(t.id)} aria-label="Close this message" className="cursor-pointer rounded p-1 text-slate-400 hover:text-slate-700">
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
