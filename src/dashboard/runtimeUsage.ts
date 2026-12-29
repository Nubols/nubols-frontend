import type { ChatSession } from '../lib/api'
import type { RuntimeTransport } from '../runtime/transport'
import type { PersonalDashboardOverview, UsageDataSource, UsageSummary } from './usage'

/** The machine answered, and said why it gives no usage. */
export class UsageRefused extends Error {}

async function readJson<T>(response: Response): Promise<T> {
  if (response.status === 403) {
    // The machine says why: this device may not see it.
    const refusal = await response.json().catch(() => null) as { error?: unknown } | null
    throw new UsageRefused(typeof refusal?.error === 'string' ? refusal.error : 'This device may not see the usage of this machine.')
  }
  if (response.status === 404) throw new UsageRefused('Update your Nubols runtime to use the personal dashboard.')
  if (!response.ok) throw new Error(`Could not load usage (HTTP ${response.status}).`)
  return response.json() as Promise<T>
}

/** What a machine's own runtime recorded, for its dashboard. `cacheKey` names the machine. */
export function runtimeUsageDataSource(transport: RuntimeTransport, cacheKey: string): UsageDataSource {
  return {
    cacheKey,
    async load(days, signal) {
      const personal = await readJson<UsageSummary>(await transport.request(`/usage?days=${days}`, { signal }))
      if (personal.scope !== 'local' || personal.rangeDays !== days) throw new Error('The runtime returned an incompatible usage summary.')
      return { personal }
    },
    async loadOverview(signal): Promise<PersonalDashboardOverview> {
      const [chats, models] = await Promise.all([
        transport.request('/chats', { signal }).then(readJson<{ chats: ChatSession[] }>),
        transport.request('/models', { signal }).then(readJson<{ providers?: { id: string; configured: boolean }[] }>),
      ])
      return {
        sessions: chats.chats.length,
        availableSessionIds: chats.chats.map(chat => chat.name),
        activeRuns: chats.chats.filter(chat => chat.run && ['running', 'needs_input', 'queued'].includes(chat.run.status)).length,
        connectedProviders: (models.providers ?? []).filter(provider => provider.configured).map(provider => provider.id),
      }
    },
  }
}
