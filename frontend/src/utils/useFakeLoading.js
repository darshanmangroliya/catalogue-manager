import { useEffect, useState } from 'react'

// Simulates network latency so loading states are visible in the mockup.
export default function useFakeLoading(ms = 700) {
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const t = setTimeout(() => setLoading(false), ms)
    return () => clearTimeout(t)
  }, [ms])
  return loading
}
