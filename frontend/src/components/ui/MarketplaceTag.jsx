// Always the full platform name (Meesho / Flipkart). `short` is kept for older callers and only tightens spacing.
export default function MarketplaceTag({ marketplace, short = false }) {
  const fk = marketplace === 'Flipkart'
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md ring-1 ring-inset ${short ? 'px-1.5' : 'px-2'} py-0.5 text-xs font-medium ${
        fk ? 'bg-blue-50 text-blue-700 ring-blue-200' : 'bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${fk ? 'bg-blue-500' : 'bg-fuchsia-500'}`} />
      {marketplace}
    </span>
  )
}
