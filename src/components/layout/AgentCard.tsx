import { memo, type MouseEvent } from 'react'
import { motion } from 'framer-motion'
import { Wrench } from 'lucide-react'
import type { AgentInfo, ModelInfo, ReasoningEffort, SecurityMode } from '#nubols/lib/api'
import { isBuiltInAgent, type AgentChange, usesDefaultModel } from '#nubols/lib/agentDocument'
import { ordinaryPolicies, shownPolicy, type ToolPolicies } from '#nubols/lib/toolPolicy'
import { AgentIconPicker } from '../ui/agent-icon'
import { AgentDeleteButton } from './AgentDeleteButton'
import { formatName } from './formatName'
import type { CapabilityKind } from '../ui/capability-metadata'
import { InlineCapabilityCount } from '../ui/runtime-metadata'
import { modelForSlug } from '../ui/runtime-metadata-utils'
import { RuntimeModelSelector } from '../ui/runtime-model-selector'
import { SecurityModeSelect } from '../ui/security-mode-select'
import { ToolPolicyPicker } from '../ui/tool-policy-picker'
import { WorkspaceCard } from '../ui/workspace-card'

/**
 * An agent. Its icon, model, security and tools change right here; the rest of
 * the card opens its editor. Its pickers make it heavy, so it is drawn again
 * only when something it shows changes.
 */
export const AgentCard = memo(function AgentCard({ agent, defaults, models, toolNames, onOpen: open, onChange: change, onDelete: remove, index, reduceMotion, readOnly = false }: {
  agent: AgentInfo
  /** What an agent that leaves these out runs with. */
  defaults: { model: string; effort: ReasoningEffort; securityMode: SecurityMode }
  models: ModelInfo[]
  toolNames: string[]
  onOpen: (agent: AgentInfo) => void
  onChange: (agent: AgentInfo, change: AgentChange) => void
  onDelete: (agent: AgentInfo) => void
  index: number
  reduceMotion: boolean
  /** It can be read here, not changed. */
  readOnly?: boolean
}) {
  const onOpen = () => open(agent), onChange = (next: AgentChange) => change(agent, next), onDelete = () => remove(agent)
  // The title's button also covers the card, but not in Safari, nor over the counts.
  // Its controls and what they open (elsewhere on the page) keep their own clicks.
  const openFromCard = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element
    if (event.currentTarget.contains(target) && !target.closest('button')) onOpen()
  }
  const isDefault = agent.name === 'Default'
  // Runtimes from before v0.4.0 keep no icon and cannot delete an agent.
  const current = agent.icon !== undefined
  const tools = (isDefault ? agent.profile?.tools ?? {} : agent.tools ?? {}) as ToolPolicies
  const ordinary = isDefault ? ordinaryPolicies(agent.ordinary_tools ?? agent.tools ?? {}) : undefined
  const toolCount = Object.values(isDefault && !Object.keys(tools).length ? ordinary! : tools).filter(shownPolicy).length
  const capabilityCounts: Array<{ kind: CapabilityKind; count: number }> = [
    { kind: 'mcps', count: agent.mcp?.length ?? 0 },
    { kind: 'skills', count: agent.skills?.length ?? 0 },
    { kind: 'commands', count: agent.commands?.length ?? 0 },
    { kind: 'hooks', count: agent.hooks?.length ?? 0 },
    { kind: 'rules', count: agent.rules?.length ?? 0 },
  ]
  const chooseModel = (choice: string) => {
    if (choice === 'default' && isDefault) return
    const model = choice === 'default' ? null : choice
    const efforts = modelForSlug(models, model ?? defaults.model)?.reasoning_efforts
    const keepsEffort = !agent.reasoning_effort || !efforts?.length || efforts.includes(agent.reasoning_effort)
    onChange(keepsEffort ? { model } : { model, reasoning_effort: null })
  }
  return (
    <WorkspaceCard asChild>
      <motion.article
        className="group/card flex cursor-pointer flex-col"
        onClick={openFromCard}
        initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.985, filter: 'blur(3px)' }}
        animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
        transition={reduceMotion
          ? { duration: 0 }
          : { duration: 0.42, delay: Math.min(index, 8) * 0.045, ease: [0.22, 1, 0.36, 1] }}>
        <div className="flex items-center gap-2">
          <AgentIconPicker agent={agent} className="relative z-10" onChange={current && !readOnly ? onChange : undefined} />
          <h2 className="min-w-0 flex-1 text-ui-lg font-semibold text-white/85">
            {/* Covers the card, so a click beside the controls opens the agent. */}
            <button type="button" onClick={onOpen}
              className="block max-w-full truncate text-left outline-none after:absolute after:inset-0 after:rounded-[var(--radius-surface)] focus-visible:after:[outline:var(--focus-ring-width-strong)_solid_var(--focus-ring-color-strong)] focus-visible:after:-outline-offset-2">
              {formatName(agent.name)}
            </button>
          </h2>
          {isDefault && <span className="rounded-[var(--radius-pill)] bg-white/[0.08] px-2 py-0.5 text-ui-2xs text-white/45">Default</span>}
          {current && !readOnly && !isBuiltInAgent(agent.name) && (
            <AgentDeleteButton name={agent.name} onDelete={onDelete} size="compact"
              className="relative z-10 opacity-0 transition-opacity focus-visible:opacity-100 aria-expanded:opacity-100 group-focus-within/card:opacity-100 group-hover/card:opacity-100 [@media(hover:none)]:opacity-100" />
          )}
        </div>
        <p className={`mt-4 line-clamp-3 min-h-[54px] text-ui-sm leading-relaxed ${agent.description ? 'text-white/48' : 'text-[var(--color-text-disabled)]'}`}>
          {agent.description || 'Add a description'}
        </p>
        <div className="-mx-2 -mb-1.5 mt-auto flex min-w-0 flex-wrap items-center gap-y-1 pt-2 text-ui-xs max-sm:text-ui-sm text-[var(--color-text-muted)]">
          <div inert={readOnly} className="relative z-10 flex min-w-0 max-w-full items-center">
            <RuntimeModelSelector
              appearance="card"
              models={models}
              model={isDefault ? agent.model ?? defaults.model : defaults.model}
              inheritedModel={isDefault ? agent.model ?? defaults.model : defaults.model}
              modelOverride={isDefault ? null : agent.model ?? null}
              inherits={usesDefaultModel(agent)}
              reasoningEffort={agent.reasoning_effort ?? defaults.effort}
              reasoningEffortOverride={isDefault ? null : agent.reasoning_effort ?? null}
              inheritedReasoningEffort={isDefault ? agent.reasoning_effort ?? defaults.effort : defaults.effort}
              onSwitchModel={chooseModel}
              onSwitchReasoningEffort={choice => onChange({ reasoning_effort: choice === 'default' ? null : choice })}
            />
            <SecurityModeSelect
              appearance="card"
              mode={agent.security_mode ?? defaults.securityMode}
              selectedMode={agent.security_mode ?? 'default'}
              onChange={mode => onChange({ security_mode: mode === 'default' ? null : mode })}
            />
            <ToolPolicyPicker names={toolNames} tools={tools} ordinary={ordinary} onChange={next => onChange({ tools: next })} side="top">
              <button type="button" aria-label={`Tools: ${toolCount} on`}
                className="mobile-control mobile-card-control flex h-(--control-height-xs) shrink-0 items-center gap-1 rounded-lg px-2 text-ui-xs outline-none transition-colors hover:bg-white/[0.06] hover:text-white/90 focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] aria-expanded:bg-white/[0.06] aria-expanded:text-white/90">
                <Wrench size={12} className="max-sm:size-3.5" aria-hidden="true" />{toolCount}
              </button>
            </ToolPolicyPicker>
          </div>
          {capabilityCounts.some(({ count }) => count > 0) && (
            <div className="relative z-10 flex items-center gap-3 px-2">
              {capabilityCounts.map(({ kind, count }) => count > 0 && <InlineCapabilityCount key={kind} kind={kind} count={count} />)}
            </div>
          )}
        </div>
      </motion.article>
    </WorkspaceCard>
  )
})
