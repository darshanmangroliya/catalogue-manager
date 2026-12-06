export default function MarketplaceTag({ marketplace, short = false }) {
  const fk = marketplace === 'Flipkart'
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold ${
        fk ? 'bg-blue-50 text-blue-700' : 'bg-fuchsia-50 text-fuchsia-700'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${fk ? 'bg-blue-600' : 'bg-fuchsia-600'}`} />
      {short ? (fk ? 'FK' : 'MS') : marketplace}
    </span>
  )
}
