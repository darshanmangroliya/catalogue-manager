import { Inbox } from 'lucide-react'

export default function EmptyState({ title = 'Nothing here yet', message, action, icon: Icon = Inbox }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="rounded-[10px] border border-slate-200 bg-white p-3 text-slate-700 shadow-xs">
        <Icon className="h-6 w-6" />
      </div>
      <p className="mt-4 text-base font-semibold text-slate-900">{title}</p>
      {message && <p className="mt-1 max-w-sm text-sm text-slate-500">{message}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}
