import type { PlanLimits, PlanWindow } from '../lib/api'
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

const PLAN_NAMES: Record<string, string> = {
  codex: 'ChatGPT', 'openai-chatgpt': 'ChatGPT', 'claude-agent': 'Claude', 'opencode-go': 'OpenCode Go', antigravity: 'Google Antigravity',
}

export interface PlanRow {
  name: string
  provider: string
  usage?: SubscriptionUsage
  /** The plan's limits, shortest window first; one group unless it has several sets. */
  groups: { name: string; windows: PlanRowWindow[] }[]
}

export interface PlanRowWindow extends PlanWindow {
  /** Of several machines: how many of them reported it, when more than one. */
  averageOf?: number
  /** They reset at different times; `resetsAt` is the first. */
  resetsVary?: boolean
}

/** One row per plan: what this runtime used of it, and the limits its provider reported. */
export function planRows(summary: Pick<UsageSummary, 'subscriptions' | 'planWindows' | 'claudeUsageWindows'>, latest?: PlanWindow[] | null): PlanRow[] {
  const windows: PlanWindow[] = latest?.length ? latest
    : summary.planWindows ?? (summary.claudeUsageWindows ?? []).map(window => ({ provider: 'claude-agent', ...window }))
  const rows = new Map<string, PlanRow>()
  const row = (provider: string) => {
    const name = PLAN_NAMES[provider] ?? provider
    if (!rows.has(name)) rows.set(name, { name, provider, groups: [] })
    return rows.get(name)!
  }
  for (const usage of summary.subscriptions ?? []) row(usage.provider).usage = usage
  for (const window of windows) {
    const { groups } = row(window.provider)
    let group = groups.find(entry => entry.name === (window.group ?? ''))
    if (!group) groups.push(group = { name: window.group ?? '', windows: [] })
    group.windows.push(window)
  }
  const length = (window: PlanWindow) => window.windowMinutes || (window.id === 'five_hour' ? 300 : 10_080)
  for (const { groups } of rows.values()) {
    groups.sort((a, b) => Number(Boolean(a.name)) - Number(Boolean(b.name)))
    for (const group of groups) group.windows.sort((a, b) => length(a) - length(b))
  }
  // Plans with limits first: those are what one looks for here.
  return [...rows.values()].sort((a, b) => Number(b.groups.length > 0) - Number(a.groups.length > 0))
}

/**
 * The plans of several machines as one list: what was used of each added up,
 * and its limits averaged over the machines that reported them.
 */
export function sharedPlanRows(machines: readonly PlanRow[][], nowMs: number): PlanRow[] {
  const names = [...new Set(machines.flat().map(row => row.name))]
  return names.map((name): PlanRow => {
    const rows = machines.flatMap(plans => plans.filter(row => row.name === name))
    const used = rows.flatMap(row => row.usage ?? [])
    const sum = (key: Exclude<keyof SubscriptionUsage, 'provider'>) => used.reduce((total, usage) => total + (usage[key] ?? 0), 0)
    const groups = [...new Set(rows.flatMap(row => row.groups.map(group => group.name)))].map(group => {
      const windows = rows.flatMap(row => row.groups.find(entry => entry.name === group)?.windows ?? [])
      return { name: group, windows: [...new Set(windows.map(window => window.id))].map(id => averageWindow(windows.filter(window => window.id === id), nowMs)) }
    })
    return {
      name, provider: rows[0].provider, groups,
      usage: used.length ? {
        provider: used[0].provider, requests: sum('requests'), measuredRequests: sum('measuredRequests'), missingUsageRequests: sum('missingUsageRequests'),
        inputTokens: sum('inputTokens'), outputTokens: sum('outputTokens'), cachedTokens: sum('cachedTokens'), totalTokens: sum('totalTokens'),
        estimatedApiCost: sum('estimatedApiCost'), pricedRequests: sum('pricedRequests'),
      } : undefined,
    }
  }).sort((a, b) => Number(b.groups.length > 0) - Number(a.groups.length > 0))
}

function averageWindow(windows: readonly PlanWindow[], nowMs: number): PlanRowWindow {
  if (windows.length === 1) return windows[0]
  const now = windows.map(window => ({ window, ...currentWindow(window, nowMs) }))
  const measured = now.flatMap(item => item.usedPercent ?? [])
  const started = now.filter(item => item.started).map(item => item.window).sort((a, b) => a.resetsAt - b.resetsAt)
  const usedPercent = measured.length ? measured.reduce((total, percent) => total + percent, 0) / measured.length : undefined
  // Without `reportedAt`, one that started is never taken for an unused one.
  return started.length
    ? { ...started[0], usedPercent, reportedAt: undefined, averageOf: measured.length > 1 ? measured.length : undefined, resetsVary: started.at(-1)!.resetsAt - started[0].resetsAt > 300 }
    : { ...windows[0], usedPercent, resetsAt: 0, averageOf: measured.length > 1 ? measured.length : undefined }
}

/** The bar color of a plan's models: the one of their logo. */
export function planColor(plan: string, group = ''): string {
  if (/gemini/i.test(group)) return '#3186ff'
  // OpenAI's logo is white, black on the light theme; also for mixed groups.
  return plan === 'Claude' ? '#d97757' : 'var(--color-text-primary)'
}

/**
 * A window as it is now: one that reset since it was reported is unused, and
 * an unused one starts with the next request, so it has no reset time yet.
 */
export function currentWindow(window: PlanWindow, nowMs: number): { usedPercent?: number; started: boolean } {
  if (window.resetsAt * 1000 <= nowMs) return { usedPercent: window.usedPercent === undefined ? undefined : 0, started: false }
  const { usedPercent, windowMinutes, reportedAt } = window
  const untouched = usedPercent === 0 && !!windowMinutes && !!reportedAt && window.resetsAt - reportedAt >= windowMinutes * 60 - 60
  return { usedPercent, started: !untouched }
}

/** A started window never reads as unused, nor a nearly full one as full. */
export function usedPercentLabel(percent: number): string {
  if (percent > 0 && percent < 1) return '<1%'
  if (percent > 99 && percent < 100) return '99%'
  return `${Math.round(percent)}%`
}

/** Why a plan shows no limits. `limits` is null while the runtime asks for them. */
export function missingLimitsNote(row: PlanRow, limits: PlanLimits | null | 'failed'): string {
  if (limits === null) return 'Checking limits…'
  if (row.name === 'Claude') return 'Reports its limits while it answers.'
  if (!Object.hasOwn(PLAN_NAMES, row.provider)) return ''
  if (limits === 'failed') return 'Could not check its limits.'
  if (!limits.askable) return 'This runtime is too old to check its limits. Restart it to update.'
  const connected = limits.askable.some(provider => PLAN_NAMES[provider] === row.name)
  // Read with the Codex CLI's sign-in, which only the CLI renews.
  if (row.name === 'ChatGPT') return connected
    ? 'Codex’s sign-in may have expired. Run codex once to renew it, or see your limits under Manage usage.'
    : 'See your limits under Manage usage.'
  return connected ? 'It reported no limits.' : 'Not signed in, so its limits can’t be read. Connect it in Settings > Providers.'
}

/** Usage outside any plan, by provider, most expensive first. */
export function apiUsage(summary: Pick<UsageSummary, 'models' | 'subscriptions'>): ApiUsage[] {
  const plans = new Set(summary.subscriptions?.map(plan => plan.provider))
  const providers = new Map<string, ApiUsage>()
  for (const model of summary.models) {
    if (plans.has(model.provider) || model.provider === 'antigravity') continue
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
  /** With several machines: which one, and the session's name there. */
  machine?: string
  chatName?: string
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
  planWindows?: PlanWindow[]
  /** From runtimes older than `planWindows`. */
  claudeUsageWindows?: Pick<PlanWindow, 'id' | 'usedPercent' | 'resetsAt'>[]
}
/** Optional host-provided comparison: no organization or account identifiers. */
export interface UsageComparison {
  totals: UsageTotals
  members: (UsageTotals & { id: string; name: string })[]
}
export interface UsageSnapshot {
  personal: UsageSummary
  comparison?: UsageComparison | null
  /** With several machines: each one's own usage, or why it is not included. */
  machines?: MachineUsage[]
}
export interface MachineUsage { id: string; label: string; usage?: UsageSummary; error?: string }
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
