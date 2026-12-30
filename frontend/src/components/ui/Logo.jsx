// The app's mark: a draped saree fold with its gold border. The same drawing is public/favicon.svg.
export default function Logo({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="var(--color-indigo-600)" />
      <path d="M8 8h16c0 9-6 16-16 16z" fill="#fff" />
      <path d="M24 13.5c-1.6 5.6-5.4 9.4-11 10.5H24z" fill="var(--color-zari-400)" />
    </svg>
  )
}
