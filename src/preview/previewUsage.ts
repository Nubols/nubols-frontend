import type { UsageDataSource, UsageDaySummary, UsageModelDaySummary, UsageRange, UsageSummary, UsageTotals } from '../dashboard/usage'

// Made-up usage for the preview's Dashboard: two models over the range, with
// quiet days, so the charts, breakdowns and subscription rows all show.
const MODELS = [
  { provider: 'openai', model: 'gpt-5.2-codex' },
  { provider: 'anthropic', model: 'claude-opus-5-5' },
  { provider: 'anthropic', model: 'claude-sonnet-5-5' },
  { provider: 'openai', model: 'gpt-5.1-codex-mini' },
]
const SESSIONS = [
  { sessionId: 'preview-design-system', displayName: 'Refine the design system' },
  { sessionId: 'preview-runtime-api', displayName: 'Document the Runtime API' },
  { sessionId: 'preview-release-notes', displayName: 'Draft the release notes' },
]

function totals(input: number, output: number, cached: number, turns: number, cost: number): UsageTotals {
  return {
    modelTurns: turns, inputTokens: input, outputTokens: output, cachedTokens: cached,
    reasoningTokens: Math.round(output * 0.3), totalTokens: input + output,
    estimatedCostMicrousd: cost, cacheSavingsMicrousd: Math.round(cost * 0.4),
  }
}
function sum(list: UsageTotals[]): UsageTotals {
  const keys = Object.keys(totals(0, 0, 0, 0, 0)) as (keyof UsageTotals)[]
  return Object.fromEntries(keys.map(key => [key, list.reduce((total, item) => total + (item[key] ?? 0), 0)])) as unknown as UsageTotals
}

function summary(days: UsageRange): UsageSummary {
  const today = new Date()
  const modelTimeline: UsageModelDaySummary[] = []
  const timeline: UsageDaySummary[] = []
  for (let index = days - 1; index >= 0; index--) {
    const day = new Date(today)
    day.setDate(today.getDate() - index)
    const date = day.toISOString().slice(0, 10)
    const rows = MODELS.map((model, modelIndex) => {
      const wave = Math.max(0, Math.sin((index + modelIndex * 3) / 2.2))
      const input = index % 6 === 5 ? 0 : Math.round(wave * (18_000 + modelIndex * 9_000))
      return { ...model, date, ...totals(input, Math.round(input * 0.08), Math.round(input * 0.6), Math.round(input / 4_000), input * 3) }
    })
    modelTimeline.push(...rows)
    timeline.push({ date, ...sum(rows) })
  }
  const models = MODELS.map(model => ({ ...model, ...sum(modelTimeline.filter(row => row.model === model.model)) }))
  const all = sum(timeline)
  const sessions = SESSIONS.map((session, index) => ({
    ...session,
    ...totals(Math.round(all.inputTokens / (index + 2)), Math.round(all.outputTokens / (index + 2)), Math.round(all.cachedTokens / (index + 2)), Math.round(all.modelTurns / (index + 2)), Math.round(all.estimatedCostMicrousd / (index + 2))),
    lastOccurredAt: Date.now() - index * 3_600_000,
  }))
  return {
    rangeDays: days, scope: 'local', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, currency: 'USD',
    totals: all, sessions, models, timeline, modelTimeline,
    claudeUsageWindows: [
      { id: 'five_hour', usedPercent: 42, resetsAt: Math.floor(Date.now() / 1000) + 2 * 3600 },
      { id: 'seven_day', usedPercent: 93, resetsAt: Math.floor(Date.now() / 1000) + 3 * 86_400 },
    ],
    completeness: { measuredRequests: all.modelTurns, missingUsageRequests: 0, subscriptionRequests: Math.round(all.modelTurns / 3), unknownPricingRequests: 0, estimatedCostRequests: all.modelTurns },
    subscriptions: [{ provider: 'openai', requests: Math.round(all.modelTurns / 3), measuredRequests: Math.round(all.modelTurns / 3), missingUsageRequests: 0, inputTokens: Math.round(all.inputTokens / 3), outputTokens: Math.round(all.outputTokens / 3), cachedTokens: Math.round(all.cachedTokens / 3), totalTokens: Math.round(all.totalTokens / 3) }],
  }
}

export const previewUsage: UsageDataSource = {
  cacheKey: 'preview',
  async load(days) {
    await new Promise(resolve => setTimeout(resolve, 300))
    return { personal: summary(days) }
  },
  async loadOverview() {
    return { activeRuns: 1, sessions: SESSIONS.length, connectedProviders: ['openai', 'anthropic'], availableSessionIds: SESSIONS.map(session => session.sessionId) }
  },
}
