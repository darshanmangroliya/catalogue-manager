import { useId } from 'react'

// The app's mark: a draped saree fold on the brand colour. The same drawing is public/favicon.svg.
export default function Logo({ className = 'h-8 w-8' }) {
  const id = useId()
  return (
    <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="var(--color-indigo-500)" />
          <stop offset="1" stopColor="var(--color-indigo-700)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill={`url(#${id})`} />
      <path d="M8 8h16c0 9-6 16-16 16z" fill="#fff" />
      <path d="M24 13.5c-1.6 5.6-5.4 9.4-11 10.5H24z" fill="#fff" opacity=".55" />
    </svg>
  )
}
