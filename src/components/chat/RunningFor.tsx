import { useEffect, useState } from 'react'
import { elapsedTime } from '#nubols/lib/runningTerminals'

/** " · 3m 12s" after a running command, counted every second. */
export function RunningFor({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  if (now - since < 1000) return null
  return <span data-running-for className="shrink-0 whitespace-pre tabular-nums text-[var(--color-text-subtle)]"> · {elapsedTime(since, now)}</span>
}
