export type UsageRange = 7 | 30 | 90

export interface UsageTotals {
  modelTurns: number
  inputTokens: number
  outputTokens: number
  cachedTokens: number
  reasoningTokens: number
  totalTokens: number
  estimatedCostMicrousd: number
  cacheSavingsMicrousd: number
  /** What plan requests would cost at API list prices. Absent on older runtimes. */
  planCostMicrousd?: number
}

/** API spend plus what plan requests would cost at API prices, as /usage counts it. */
export const usageCost = (totals: Pick<UsageTotals, 'estimatedCostMicrousd' | 'planCostMicrousd'>) =>
  totals.estimatedCostMicrousd + (totals.planCostMicrousd ?? 0)

/** Models with the most of what is shown first; equal ones by tokens. */
export const byUsage = <T extends UsageTotals>(models: readonly T[], metric: 'cost' | 'tokens'): T[] =>
  [...models].sort((a, b) => (metric === 'cost' ? usageCost(b) - usageCost(a) : 0) || b.totalTokens - a.totalTokens)

export interface ApiUsage { provider: string; model: string; requests: number; totalTokens: number; costMicrousd: number }

/** Usage outside any plan, by provider, most expensive first. */
export function apiUsage(summary: Pick<UsageSummary, 'models' | 'subscriptions'>): ApiUsage[] {
  const plans = new Set(summary.subscriptions?.map(plan => plan.provider))
  const providers = new Map<string, ApiUsage>()
  for (const model of summary.models) {
    if (plans.has(model.provider)) continue
    const row = providers.get(model.provider) ?? { provider: model.provider, model: model.model, requests: 0, totalTokens: 0, costMicrousd: 0 }
    row.requests += model.modelTurns
    row.totalTokens += model.totalTokens
    row.costMicrousd += model.estimatedCostMicrousd
    providers.set(model.provider, row)
  }
  return [...providers.values()].sort((a, b) => b.costMicrousd - a.costMicrousd || b.totalTokens - a.totalTokens)
}
export interface UsageSessionSummary extends UsageTotals {
  sessionId: string
  displayName: string
  lastOccurredAt: number
}
export interface UsageModelSummary extends UsageTotals {
  provider: string
  model: string
}
export interface UsageDaySummary extends UsageTotals { date: string }
export interface UsageModelDaySummary extends UsageDaySummary {
  provider: string
  model: string
}
export interface UsageCompleteness {
  measuredRequests: number
  missingUsageRequests: number
  subscriptionRequests: number
  unknownPricingRequests: number
  /** Where priced amounts came from. Absent on runtimes before cost sources. */
  reportedCostRequests?: number
  estimatedCostRequests?: number
  localRequests?: number
}

/** "2 reported by providers · 5 estimated from list prices · 1 local (free)", or "" when none are known. */
export function costSourceSummary(completeness: UsageCompleteness): string {
  const count = (value: number | undefined) => value ?? 0
  const parts: string[] = []
  if (count(completeness.reportedCostRequests)) parts.push(`${count(completeness.reportedCostRequests).toLocaleString()} reported by providers`)
  if (count(completeness.estimatedCostRequests)) parts.push(`${count(completeness.estimatedCostRequests).toLocaleString()} estimated from list prices`)
  if (count(completeness.localRequests)) parts.push(`${count(completeness.localRequests).toLocaleString()} local (free)`)
  return parts.join(' · ')
}
export interface SubscriptionUsage {
  provider: string
  requests: number
  measuredRequests: number
  missingUsageRequests: number
  inputTokens: number
  outputTokens: number
  cachedTokens: number
  totalTokens: number
  /** At API list prices, in dollars, for the requests with a known price. */
  estimatedApiCost?: number
  pricedRequests?: number
}
export interface UsageSummary {
  subjectId?: string
  rangeDays: UsageRange
  scope: 'local' | 'personal'
  timezone: string
  currency: 'USD'
  totals: UsageTotals
  sessions: UsageSessionSummary[]
  models: UsageModelSummary[]
  timeline: UsageDaySummary[]
  modelTimeline: UsageModelDaySummary[]
  completeness?: UsageCompleteness
  subscriptions?: SubscriptionUsage[]
  claudeUsageWindows?: {
    id: 'five_hour' | 'seven_day'
    usedPercent?: number
    resetsAt: number
  }[]
}
/** Optional host-provided comparison: no organization or account identifiers. */
export interface UsageComparison {
  totals: UsageTotals
  members: (UsageTotals & { id: string; name: string })[]
}
export interface UsageSnapshot {
  personal: UsageSummary
  comparison?: UsageComparison | null
}
export interface UsageDataSource {
  /** Isolates cached snapshots when the host changes identity/runtime. */
  cacheKey: string
  load(days: UsageRange, signal?: AbortSignal): Promise<UsageSnapshot>
  loadOverview?: (signal?: AbortSignal) => Promise<PersonalDashboardOverview>
  clear?: () => Promise<void>
}
export interface PersonalDashboardOverview {
  activeRuns: number
  sessions: number
  connectedProviders: string[]
  /** Existing sessions that the host can open; retained deleted sessions remain statistics only. */
  availableSessionIds?: string[]
}
