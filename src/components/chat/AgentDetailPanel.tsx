import { createElement } from 'react'
import { usesDefaultModel } from '#nubols/lib/agentDocument'
import type { AgentInfo, ModelInfo } from '#nubols/lib/api'
import { shownPolicy } from '#nubols/lib/toolPolicy'
import { InlineCapabilityCount, ModelIdentity, SecurityModeIcon } from '../ui/runtime-metadata'
import { modelForSlug, securityModeLabel } from '../ui/runtime-metadata-utils'
import { toolIconFor } from '../ui/tool-icons'

const readable = (name: string) => name.replace(/[-_]+/g, ' ').replace(/^\w/, letter => letter.toUpperCase())

/**
 * The agent picker's flyout: what the agent runs with and the tools it may
 * use. The menu item beside it already names the agent.
 */
export function AgentDetailPanel({ agent, fallback, models = [] }: {
  agent?: AgentInfo
  /** The Default agent, which gives the model and security an agent leaves out. */
  fallback?: AgentInfo
  models?: ModelInfo[]
}) {
  const model = agent?.model ?? fallback?.model
  const modelInfo = model ? modelForSlug(models, model) : undefined
  const securityMode = agent?.security_mode ?? fallback?.security_mode ?? 'default'
  const tools = Object.entries(agent?.tools ?? {}).sort(([a], [b]) => a.localeCompare(b))
  const named = (policy: 'allow' | 'ask') => tools.filter(([, value]) => shownPolicy(value) === policy).map(([name]) => name)
  // Full access never asks, so there both kinds are the same.
  const full = securityMode === 'full'
  const groups = [
    { label: 'Tools', names: full ? tools.filter(([, value]) => shownPolicy(value)).map(([name]) => name) : named('allow') },
    { label: 'Tools that ask first', names: full ? [] : named('ask') },
  ].filter(group => group.names.length > 0)
  const counts = [
    { kind: 'mcps' as const, count: agent?.mcp?.length ?? 0 },
    { kind: 'skills' as const, count: agent?.skills?.length ?? 0 },
    { kind: 'commands' as const, count: agent?.commands?.length ?? 0 },
    { kind: 'hooks' as const, count: agent?.hooks?.length ?? 0 },
    { kind: 'rules' as const, count: agent?.rules?.length ?? 0 },
  ].filter(item => item.count > 0)

  return (
    // With the flyout's own padding, the same margin as other popups of text.
    <div data-agent-detail className="max-h-[min(28rem,70vh)] w-72 max-w-full space-y-3 overflow-y-auto p-0.5">
      <p className="mobile-menu-description break-words text-ui-xs leading-relaxed text-[var(--color-text-muted)]">
        {agent?.description || (agent ? 'No description.' : "Uses the workspace's default configuration.")}
      </p>
      {agent && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-ui-xs text-[var(--color-text-secondary)]">
          {model && (
            <span className="inline-flex min-w-0 max-w-full items-center gap-1">
              <ModelIdentity model={model} name={modelInfo?.display_name} provider={modelInfo?.provider}
                effort={agent.reasoning_effort ?? fallback?.reasoning_effort} />
              {usesDefaultModel(agent) && <span className="shrink-0 text-[var(--color-text-subtle)]">(Default)</span>}
            </span>
          )}
          <span aria-label={`Security mode: ${securityModeLabel(securityMode)}`} className="inline-flex shrink-0 items-center gap-1">
            <SecurityModeIcon mode={securityMode} size={13} />
            <span>{securityModeLabel(securityMode)}</span>
          </span>
          {counts.length > 0 && (
            <span className="inline-flex shrink-0 items-center gap-3">
              {counts.map(({ kind, count }) => <InlineCapabilityCount key={kind} kind={kind} count={count} />)}
            </span>
          )}
        </div>
      )}
      {groups.map(group => (
        <div key={group.label}>
          <p className="text-ui-xs font-medium text-[var(--color-text-secondary)]">
            {group.label} <span className="font-normal text-[var(--color-text-subtle)]">{group.names.length}</span>
          </p>
          <ul className="mt-1.5 flex flex-wrap gap-1">
            {group.names.map(name => (
              <li key={name} className="inline-flex items-center gap-1 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-ui-xs text-[var(--color-text-secondary)]">
                {createElement(toolIconFor(name), { size: 11, 'aria-hidden': true, className: 'shrink-0 text-[var(--color-text-muted)]' })}
                {readable(name)}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
