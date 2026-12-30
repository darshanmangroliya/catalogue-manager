// `label` says what the switch turns on, for people who can't see the text beside it.
export default function Toggle({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-indigo-600' : 'bg-slate-400'
      }`}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-white transition ${checked ? 'translate-x-5.5' : 'translate-x-0.5'}`} />
    </button>
  )
}
