import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'

const tones = {
  error: { icon: XCircle, cls: 'border-red-200 bg-red-50 text-red-800' },
  warning: { icon: AlertTriangle, cls: 'border-amber-200 bg-amber-50 text-amber-900' },
  success: { icon: CheckCircle2, cls: 'border-green-200 bg-green-50 text-green-800' },
  info: { icon: Info, cls: 'border-sky-200 bg-sky-50 text-sky-800' },
}

// A message that stays on the page: what happened, and what to do next (`action`).
export default function Alert({ tone = 'error', title, children, action, className = '' }) {
  const { icon: Icon, cls } = tones[tone]
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border px-3.5 py-2.5 text-sm ${cls} ${className}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1 basis-60">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
      {action}
    </div>
  )
}
