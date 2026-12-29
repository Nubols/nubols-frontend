import { askMachines } from '../lib/askMachines'
import { UsageRefused } from './runtimeUsage'
import type { UsageCompleteness, UsageDataSource, UsageModelDaySummary, UsageModelSummary, UsageDaySummary, UsageSummary, UsageTotals } from './usage'

export interface MachineSource { id: string; label: string; offline: boolean; source: UsageDataSource }

const TOTALS = ['modelTurns', 'inputTokens', 'outputTokens', 'cachedTokens', 'reasoningTokens', 'totalTokens', 'estimatedCostMicrousd', 'cacheSavingsMicrousd'] as const
const COMPLETENESS = ['measuredRequests', 'missingUsageRequests', 'subscriptionRequests', 'unknownPricingRequests', 'reportedCostRequests', 'estimatedCostRequests', 'localRequests'] as const

function addTotals(items: readonly UsageTotals[]): UsageTotals {
  const sum = Object.fromEntries(TOTALS.map(key => [key, items.reduce((total, item) => total + (item[key] || 0), 0)])) as unknown as UsageTotals
  const plans = items.filter(item => item.planCostMicrousd !== undefined)
  return plans.length ? { ...sum, planCostMicrousd: plans.reduce((total, item) => total + item.planCostMicrousd!, 0) } : sum
}

function addBy<T extends UsageTotals>(items: readonly T[], keyOf: (item: T) => string): T[] {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const key = keyOf(item)
    groups.set(key, [...groups.get(key) ?? [], item])
  }
  return [...groups.values()].map(group => ({ ...group[0], ...addTotals(group) }))
}

function addCompleteness(items: readonly UsageCompleteness[]): UsageCompleteness | undefined {
  if (!items.length) return undefined
  return Object.fromEntries(COMPLETENESS.filter(key => items.some(item => item[key] !== undefined))
    .map(key => [key, items.reduce((total, item) => total + (item[key] ?? 0), 0)])) as unknown as UsageCompleteness
}

/** Several machines' usage added up. Plan limits are left out: they are averaged, not added (sharedPlanRows). */
export function addUsage(parts: readonly { id: string; label: string; usage: UsageSummary }[]): UsageSummary {
  const all = parts.map(part => part.usage)
  const zones = new Set(all.map(usage => usage.timezone))
  const byDate = (a: UsageDaySummary, b: UsageDaySummary) => a.date.localeCompare(b.date)
  return {
    rangeDays: all[0].rangeDays, scope: all[0].scope, currency: 'USD',
    timezone: zones.size === 1 ? all[0].timezone : 'each machine’s time zone',
    totals: addTotals(all.map(usage => usage.totals)),
    sessions: parts.flatMap(({ id, label, usage }) => usage.sessions.map(session => ({ ...session, sessionId: `${id}/${session.sessionId}`, chatName: session.sessionId, machine: label })))
      .sort((a, b) => b.lastOccurredAt - a.lastOccurredAt),
    models: addBy<UsageModelSummary>(all.flatMap(usage => usage.models), model => `${model.provider}\n${model.model}`),
    timeline: addBy<UsageDaySummary>(all.flatMap(usage => usage.timeline), day => day.date).sort(byDate),
    modelTimeline: addBy<UsageModelDaySummary>(all.flatMap(usage => usage.modelTimeline ?? []), day => `${day.date}\n${day.provider}\n${day.model}`).sort(byDate),
    completeness: addCompleteness(all.flatMap(usage => usage.completeness ?? [])),
    // Only tells plans from API keys here; sharedPlanRows lists them.
    subscriptions: all.flatMap(usage => usage.subscriptions ?? []),
  }
}

/** The usage of every machine together, with each one's own beside it. */
export function allMachinesDataSource(machines: readonly MachineSource[]): UsageDataSource {
  return {
    cacheKey: `all:${machines.map(machine => machine.source.cacheKey).join('|')}`,
    async load(days, signal) {
      const asked = await askMachines(machines.filter(machine => !machine.offline), async (machine, within) => {
        try { return await machine.source.load(days, within) } catch (error) {
          if (error instanceof UsageRefused) return error
          throw error
        }
      }, signal)
      const answers = new Map(asked.map(answer => [answer.machine.id, answer]))
      const each = machines.map(({ id, label }) => {
        const answer = answers.get(id)?.value
        return answer instanceof UsageRefused ? { id, label, error: answer.message } : { id, label, usage: answer?.personal }
      })
      const included = each.flatMap(({ id, label, usage }) => usage ? [{ id, label, usage }] : [])
      if (!included.length) throw new Error(each.find(machine => machine.error)?.error ?? 'None of your machines can be reached.')
      return { personal: addUsage(included), machines: each }
    },
  }
}
