export default function SkeletonRows({ rows = 5, cols = 5 }) {
  return Array.from({ length: rows }).map((_, r) => (
    <tr key={r} className="border-t border-slate-100">
      {Array.from({ length: cols }).map((__, c) => (
        <td key={c} className="px-4 py-4">
          <div className="h-3.5 animate-pulse rounded bg-slate-200/70" style={{ width: `${50 + ((r + c) % 4) * 12}%` }} />
        </td>
      ))}
    </tr>
  ))
}
