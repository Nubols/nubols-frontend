import type { ReasoningEffort, SecurityMode, SessionInfo } from '#nubols/lib/api'
import { recall, remember } from '#nubols/lib/remembered'
import type { RuntimeTransport } from '#nubols/runtime/transport'

export type ExplicitSecurityMode = Exclude<SecurityMode, 'default'>

/** What the composer shows for a chat: its agent, folder, security, model and effort. */
export interface SessionSettings {
  session: SessionInfo | null
  agent: string | null
  cwd: string
  securityMode: SecurityMode
  securityModeOverride: ExplicitSecurityMode | null
  reasoningEffort: ReasoningEffort
  reasoningEffortOverride: ReasoningEffort | null
  model: string
  modelOverride: string | null
}

export function sessionSecurityOverride(session: SessionInfo): ExplicitSecurityMode | null {
  if (session.security_mode_override !== undefined)
    return session.security_mode_override
  // Compatibility with runtimes predating security_mode_override. Those
  // exposed only the effective value, so preserve a non-default selection.
  return session.security_mode === 'default' ? null : session.security_mode
}

export function settingsFromSession(session: SessionInfo): SessionSettings {
  return {
    session,
    agent: session.agent ?? null,
    cwd: session.cwd ?? session.workspace_root ?? '.',
    securityMode: session.security_mode ?? 'default',
    securityModeOverride: sessionSecurityOverride(session),
    reasoningEffort: session.reasoning_effort ?? 'medium',
    reasoningEffortOverride: session.reasoning_effort_override ?? null,
    model: session.model ?? '',
    modelOverride: session.model_override ?? null,
  }
}

const isSettings = (value: unknown): value is SessionSettings => Boolean(value) && typeof value === 'object' && 'securityMode' in (value as object)
const key = (chat: string) => `session-settings:${chat}`

/** A chat's last known settings on this runtime, so opening it shows them at once. */
export const recallSettings = (transport: RuntimeTransport, chat: string) => recall(transport, key(chat), isSettings)
export const rememberSettings = (transport: RuntimeTransport, chat: string, settings: SessionSettings) => remember(transport, key(chat), settings)
