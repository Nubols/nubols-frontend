import type { MachineUsage, UsageSummary as PersonalUsageResponse, UsageComparison as OrganizationUsageResponse } from './usage'

export type ReadyUsageState = {
  status: 'ready'
  personal: PersonalUsageResponse
  organization: OrganizationUsageResponse | null
  machines?: MachineUsage[]
}


export const usageSnapshotCache = new Map<string, ReadyUsageState>()

export function invalidateUsageSnapshots(cacheKey: string): void {
  for (const key of usageSnapshotCache.keys())
    if (key.startsWith(`${cacheKey}:`)) usageSnapshotCache.delete(key)
}

export function usageSnapshotKey(cacheKey: string, rangeDays: number) {
  return `${cacheKey}:${rangeDays}`
}

