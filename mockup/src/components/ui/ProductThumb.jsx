// Offline placeholder "photo": a fabric-coloured swatch with a drape pattern.
export default function ProductThumb({ product, size = 'md', src }) {
  const dims = { sm: 'h-9 w-9', md: 'h-12 w-12', lg: 'h-24 w-24', xl: 'h-40 w-full' }[size]
  if (src) return <img src={src} alt="" className={`${dims} rounded-lg object-cover`} />
  const hex = product?.hex || '#94a3b8'
  return (
    <div
      className={`${dims} shrink-0 overflow-hidden rounded-lg ring-1 ring-black/5`}
      style={{
        background: `repeating-linear-gradient(135deg, ${hex} 0 10px, color-mix(in srgb, ${hex} 80%, white) 10px 14px), ${hex}`,
      }}
    >
      <div className="h-full w-full bg-gradient-to-t from-amber-300/50 via-transparent to-transparent" />
    </div>
  )
}
