import { useId } from 'react'

const GOLD = 'var(--color-zari-400)'
const DARK = 'var(--color-indigo-950)'

// One repeat of the zari border, 24 long: temple points, a band of diamonds and the gold edge.
function BorderRepeat() {
  return (
    <>
      <rect width="80" height="24" fill={DARK} />
      <path d="M0 0H20V24H0z" fill="var(--color-indigo-900)" />
      <path d="M20 0v24L4 12z" fill={GOLD} />
      <path d="M20 0h3v24h-3z" fill={GOLD} />
      <path d="M41 2l9 10-9 10-9-10z" fill="none" stroke={GOLD} strokeWidth="1.5" />
      <path d="M41 8l3.6 4-3.6 4-3.6-4z" fill={GOLD} />
      <path d="M59 0h2v24h-2zM64 0h16v24H64z" fill={GOLD} />
      <path d="M72 0v24" stroke="var(--color-zari-700)" strokeWidth="1" strokeDasharray="2 2" opacity="0.6" />
    </>
  )
}

/**
 * The sign-in page's picture: indigo cloth with small woven flowers beside a zari border.
 *   edge: 'right' | 'bottom'. Decoration only, so screen readers skip it.
 */
export default function SareeCloth({ edge = 'right', className = '' }) {
  const id = useId()
  const right = edge === 'right'
  return (
    <div aria-hidden="true" className={`absolute inset-0 overflow-hidden bg-indigo-900 ${className}`}>
      {/* The flowers start clear of the headline, and a phone has no room for them. */}
      <svg className="h-full w-full max-sm:hidden" style={{ maskImage: 'linear-gradient(to right, transparent 32rem, black 40rem)' }}>
        <defs>
          <pattern id={`${id}butti`} width="112" height="112" patternUnits="userSpaceOnUse">
            {[[28, 28], [84, 84]].map(([x, y]) => (
              <g key={x} transform={`translate(${x} ${y})`}>
                {[0, 60, 120, 180, 240, 300].map((a) => <path key={a} d="M0 -3.5C3.6 -7 3.2 -11.5 0 -15C-3.2 -11.5 -3.6 -7 0 -3.5z" transform={`rotate(${a})`} fill="var(--color-indigo-600)" opacity="0.75" />)}
                <circle r="2" fill={GOLD} />
              </g>
            ))}
            {[[84, 28], [28, 84]].map(([x, y]) => <path key={x} d="M0 -3.5L3 0 0 3.5 -3 0z" transform={`translate(${x} ${y})`} fill="var(--color-indigo-600)" opacity="0.7" />)}
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id}butti)`} />
      </svg>
      <svg className={right ? 'absolute inset-y-0 right-0 h-full w-20' : 'absolute inset-x-0 bottom-0 h-10 w-full'}>
        <defs>
          <pattern id={`${id}edge`} width="80" height="24" patternUnits="userSpaceOnUse" patternTransform={right ? undefined : 'scale(0.5) matrix(0 1 1 0 0 0)'}>
            <BorderRepeat />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id}edge)`} />
      </svg>
    </div>
  )
}
