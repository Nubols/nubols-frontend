import type { AgentInfo, ModelInfo } from '#nubols/lib/api'
import { cn } from '#nubols/lib/utils'
import { InlineCapabilityCount, ModelIdentity, SecurityModeIcon } from '../ui/runtime-metadata'
import { modelForSlug, securityModeLabel } from '../ui/runtime-metadata-utils'

const permissionOrder = ['allow', 'ask', 'deny'] as const
const permissionStyle: Record<string, { label: string; dot: string }> = {
  allow: { label: 'allowed', dot: 'bg-[var(--color-status-success)]' },
  ask: { label: 'ask first', dot: 'bg-[var(--color-status-warning)]' },
  deny: { label: 'denied', dot: 'bg-[var(--color-status-danger)]' },
}
const readable = (name: string) => name.replace(/[-_]+/g, ' ')

/**
 * The agent picker's flyout: the body of the agent's card on the Agents page
 * (description, model, security and capability counts), then the tools it
 * may use, by permission. The menu item beside it already names the agent.
 */
export function AgentDetailPanel({ agent, fallback, models = [] }: {
  agent?: AgentInfo
  /** The Default agent, which gives the model and security an agent leaves out. */
  fallback?: AgentInfo
  models?: ModelInfo[]
}) {
  const tools = Object.entries(agent?.tools ?? {})
  const byPermission = permissionOrder
    .map(permission => ({ permission, names: tools.filter(([, value]) => value === permission).map(([name]) => name).sort() }))
    .filter(group => group.names.length > 0)
  const model = agent?.model ?? fallback?.model
  const modelInfo = model ? modelForSlug(models, model) : undefined
  const securityMode = agent?.security_mode ?? fallback?.security_mode ?? 'default'
  const counts = [
    { kind: 'mcps' as const, count: agent?.mcp?.length ?? 0 },
    { kind: 'skills' as const, count: agent?.skills?.length ?? 0 },
    { kind: 'commands' as const, count: agent?.commands?.length ?? 0 },
    { kind: 'hooks' as const, count: agent?.hooks?.length ?? 0 },
    { kind: 'rules' as const, count: agent?.rules?.length ?? 0 },
  ].filter(item => item.count > 0)

  return (
    <div data-agent-detail className="max-h-[min(28rem,70vh)] w-72 max-w-full overflow-y-auto p-3">
      <p className="mobile-menu-description break-words text-ui-sm leading-relaxed text-white/48">
        {agent?.description || (agent ? 'No description provided.' : "Uses the workspace's default configuration.")}
      </p>
      {agent && (
        <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-ui-xs text-[var(--color-text-muted)]">
          {model && (
            <span className="inline-flex min-w-0 max-w-full items-center gap-1">
              <ModelIdentity model={model} name={modelInfo?.display_name} provider={modelInfo?.provider}
                effort={agent.reasoning_effort ?? fallback?.reasoning_effort} />
              {!agent.model && <span className="shrink-0 text-[var(--color-text-subtle)]">(Default)</span>}
            </span>
          )}
          <span aria-label={`Security mode: ${securityModeLabel(securityMode)}`} className="inline-flex shrink-0 items-center gap-1">
            <SecurityModeIcon mode={securityMode} size={13} />
            <span>{securityModeLabel(securityMode)}</span>
          </span>
          {tools.length > 0 && <InlineCapabilityCount kind="tools" count={tools.length} />}
          {counts.map(({ kind, count }) => <InlineCapabilityCount key={kind} kind={kind} count={count} />)}
        </div>
      )}
      {byPermission.length > 0 && (
        <div className="mt-3 space-y-2 border-t border-[var(--color-border-subtle)] pt-3">
          {byPermission.map(group => (
            <div key={group.permission} className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-ui-xs text-[var(--color-text-secondary)]">
                <span aria-hidden="true" className={cn('size-1.5 rounded-full', permissionStyle[group.permission].dot)} />
                {group.names.length} {permissionStyle[group.permission].label}
              </div>
              <p className="text-ui-xs leading-5 text-[var(--color-text-muted)]">{group.names.map(readable).join(', ')}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
