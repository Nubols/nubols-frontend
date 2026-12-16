import { useEffect } from 'react'
import { fetchPlanLimits, runtimeTransport, type PlanWindow } from '#nubols/lib/api'
import { useRemembered } from '#nubols/hooks/useRemembered'
import { UsageMeter } from '#nubols/components/ui/usage-meter'
import { planWindowLabel } from './planUsage'
import { SkeletonWhen } from '#nubols/components/ui/skeleton'
import { PLACEHOLDER_PLAN_WINDOWS } from '#nubols/lib/placeholders'

const isPlanWindows = (value: unknown): value is PlanWindow[] => Array.isArray(value)

/**
 * One provider's plan windows (five-hour, weekly…) for the account menu.
 * Loads when shown; providers report their windows during a turn.
 */
export function PlanUsagePanel({ provider, name }: { provider: string; name: string }) {
  const [windows, setWindows] = useRemembered<PlanWindow[] | 'loading' | 'failed', PlanWindow[]>(
    runtimeTransport(), `plan-limits:${provider}`, 'loading', isPlanWindows, true)
  useEffect(() => {
    let active = true
    void fetchPlanLimits()
      .then(all => { if (active) setWindows(all.filter(window => window.provider === provider)) })
      .catch(() => { if (active) setWindows('failed') })
    return () => { active = false }
  }, [provider, setWindows])

  return (
    <div className="w-72 max-w-full p-2">
      <p className="px-1 pb-2 text-ui-sm font-medium text-[var(--color-text-primary)]">{name} plan</p>
      {windows === 'failed' ? (
        <p className="px-1 pb-1 text-ui-sm text-[var(--color-text-muted)]">Could not load usage.</p>
      ) : windows.length === 0 ? (
        <p className="px-1 pb-1 text-ui-sm leading-5 text-[var(--color-text-muted)]">
          No limits reported yet. {name} reports them while it answers.
        </p>
      ) : (
        <SkeletonWhen loading={windows === 'loading'} label="Loading usage">
        <div className="space-y-3 px-1 pb-1">
          {[...(windows === 'loading' ? PLACEHOLDER_PLAN_WINDOWS : windows)].sort((a, b) => (a.windowMinutes ?? 0) - (b.windowMinutes ?? 0)).map(window => {
            const label = planWindowLabel(window)
            return (
              <div key={window.id}>
                <div className="flex items-baseline justify-between gap-3 text-ui-sm">
                  <span className="text-[var(--color-text-secondary)]">{label}</span>
                  <span className="tabular-nums text-[var(--color-text-muted)]">
                    {typeof window.usedPercent === 'number' ? `${Math.round(window.usedPercent)}% used` : 'Usage not reported'}
                  </span>
                </div>
                {typeof window.usedPercent === 'number' && <UsageMeter percent={window.usedPercent} label={`${name} ${label}`} className="mt-1.5 w-full" />}
                <p className="mt-1 text-ui-xs text-[var(--color-text-disabled)]">
                  Resets {new Date(window.resetsAt * 1000).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}
                </p>
              </div>
            )
          })}
        </div>
        </SkeletonWhen>
      )}
    </div>
  )
}
