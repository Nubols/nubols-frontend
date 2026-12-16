import { recall, remember } from '#nubols/lib/remembered'
import type { RuntimeTransport } from '#nubols/runtime/transport'

export type KnownCliState = 'unavailable' | 'missing' | 'signed_out' | 'connected'
export const isKnownCliState = (value: unknown): value is KnownCliState =>
  value === 'unavailable' || value === 'missing' || value === 'signed_out' || value === 'connected'

export type KnownChatGptState = 'connected' | 'disconnected'
export const isKnownChatGptState = (value: unknown): value is KnownChatGptState =>
  value === 'connected' || value === 'disconnected'

export interface SavedKeyState { connected: boolean; stored: boolean }
export const isKnownKeyState = (value: unknown): value is SavedKeyState | 'unsupported' =>
  value === 'unsupported' || (typeof value === 'object' && value !== null && 'connected' in value && 'stored' in value)

export interface OllamaStatus {
  available?: boolean
  base_url?: string
  models?: number
  error?: string
}
export const isKnownOllamaStatus = (value: unknown): value is OllamaStatus | 'unsupported' =>
  value === 'unsupported' || (typeof value === 'object' && value !== null)

export interface ApiKeyStatus {
  authenticated?: boolean
  /** Saved through the runtime. Absent on routes that cannot tell, such as OpenCode Go. */
  stored?: boolean
}
export function savedKeyState(payload: ApiKeyStatus | null): SavedKeyState | 'unsupported' {
  if (!payload) return 'unsupported'
  const connected = Boolean(payload.authenticated)
  return { connected, stored: payload.stored ?? connected }
}

type Payload = Record<string, unknown> | null
const keyStatus = { parse: (payload: Payload): unknown => savedKeyState(payload), known: isKnownKeyState }
const cliStatus = { parse: (payload: Payload): unknown => payload ? payload.status : 'unavailable', known: isKnownCliState }
const statuses: Record<string, { parse: (payload: Payload) => unknown; known: (value: unknown) => boolean }> = {
  '/auth/chatgpt': {
    // Unavailable comes with an explanation that only the panel shows.
    parse: payload => !payload || payload.available === false ? undefined : payload.authenticated ? 'connected' : 'disconnected',
    known: isKnownChatGptState,
  },
  '/auth/claude': cliStatus,
  '/auth/antigravity': cliStatus,
  '/auth/opencode': keyStatus,
  '/auth/openrouter': keyStatus,
  '/auth/ollama': { parse: payload => payload ?? 'unsupported', known: isKnownOllamaStatus },
  '/auth/firecrawl': keyStatus,
}

/** Loads provider statuses for Settings to show at once when it opens them. */
export async function preloadProviders(transport: RuntimeTransport, onlyMissing: boolean): Promise<void> {
  await Promise.all(Object.entries(statuses).map(async ([route, { parse, known }]) => {
    const isKnown = (value: unknown): value is unknown => known(value)
    const before = recall(transport, route, isKnown)
    if (onlyMissing && before !== undefined) return
    try {
      const response = await transport.request(route)
      if (!response.ok && response.status !== 404) return
      const value = parse(response.ok ? await response.json() as Payload : null)
      // The panel may have learned something newer meanwhile, such as a sign-in.
      if (known(value) && recall(transport, route, isKnown) === before) remember(transport, route, value, true)
    } catch { /* the panel checks again and reports problems */ }
  }))
}
