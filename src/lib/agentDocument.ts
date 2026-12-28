import type { AgentInfo, SecurityMode } from './api'
import type { ToolPolicies } from './toolPolicy'

/** Agents that are part of Nubols: they can be changed, not deleted. */
export const isBuiltInAgent = (name: string) => ['default', 'configurer'].includes(name.toLowerCase())

/** Whether an agent runs on the default model and effort, which are the Default agent's own. With an effort of its own it does not. */
export const usesDefaultModel = (agent: Pick<AgentInfo, 'name' | 'model' | 'reasoning_effort'>) =>
  agent.name === 'Default' || (!agent.model && !agent.reasoning_effort)

export interface AgentDraft {
  name: string
  description: string
  icon: string
  color: string
  prompt: string
  /** Nubols' own instructions come before the prompt; otherwise the prompt takes their place. */
  baseInstructions: boolean
  model: string
  reasoningEffort: string
  thinking: boolean
  mcps: string[]
  tools: ToolPolicies
  skills: string[]
  hooks: string[]
  rules: string[]
  commands: string[]
  securityMode: SecurityMode
  contextLimit: string
  autoSummarize: boolean
  temperature: string
  maxTokens: string
  inheritSkills: boolean
  /** Lists its file leaves empty on purpose; leaving one out would inherit all. */
  emptyLists: string[]
}

export function emptyDraft(): AgentDraft {
  return { name: '', description: '', icon: '', color: '', prompt: '', baseInstructions: true, model: '', reasoningEffort: 'default', thinking: false, mcps: [], tools: {}, skills: [], hooks: [], rules: [], commands: [], securityMode: 'default', contextLimit: '', autoSummarize: false, temperature: '', maxTokens: '', inheritSkills: false, emptyLists: [] }
}

export function draftFromAgent(agent: AgentInfo): AgentDraft {
  const defaultProfile = agent.name === 'Default' ? agent.profile : undefined
  const source: AgentInfo = agent.name === 'Default' && agent.profile
    ? { name: agent.name, ...agent.profile }
    : agent
  return {
    name: source.name,
    description: source.description ?? '',
    icon: source.icon ?? '',
    color: source.color ?? '',
    prompt: source.prompt ?? '',
    baseInstructions: source.base_instructions !== false,
    model: source.model ?? '',
    reasoningEffort: source.reasoning_effort ?? (source.thinking ? 'medium' : 'default'),
    thinking: source.thinking ?? false,
    mcps: [...(source.mcp ?? [])],
    tools: { ...(source.tools ?? {}) } as AgentDraft['tools'],
    skills: [...(defaultProfile && !Object.prototype.hasOwnProperty.call(defaultProfile, 'skills') ? (agent.skills ?? []) : (source.skills ?? []))],
    hooks: [...(source.hooks ?? [])],
    rules: [...(source.rules ?? [])],
    commands: [...(source.commands ?? [])],
    securityMode: source.security_mode ?? 'default',
    contextLimit: source.context_limit?.toString() ?? '',
    autoSummarize: source.auto_summarize ?? false,
    temperature: source.temperature?.toString() ?? '',
    maxTokens: source.max_tokens?.toString() ?? '',
    inheritSkills: Boolean(defaultProfile && !Object.prototype.hasOwnProperty.call(defaultProfile, 'skills')),
    emptyLists: (['mcp', 'hooks', 'rules', 'commands'] as const).filter(key => source[key]?.length === 0),
  }
}

/** `next`, with the fields changed between `before` and `after`. */
export function withDraftChanges(next: AgentDraft, before: AgentDraft, after: AgentDraft): AgentDraft {
  const changed = Object.entries(after).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof AgentDraft]))
  return { ...next, ...Object.fromEntries(changed) }
}

type Instructions = Pick<AgentDraft, 'prompt' | 'baseInstructions'>

/**
 * What the checkbox does to the text. Without a text of its own, an agent that
 * stops using Nubols' instructions gets a copy of them to edit; an unedited
 * copy goes away when it uses them again.
 */
export function withBaseInstructions({ prompt }: Pick<AgentDraft, 'prompt'>, baseInstructions: boolean, shipped: string): Instructions {
  if (!baseInstructions) return { prompt: prompt.trim() ? prompt : shipped.trim(), baseInstructions }
  return { prompt: prompt.trim() === shipped.trim() ? '' : prompt, baseInstructions }
}

const toolLines = (tools: ToolPolicies) => {
  const listed = Object.entries(tools).filter(([, policy]) => policy)
  return listed.length ? ['tools:', ...listed.map(([name, policy]) => `  ${name}: ${policy}`)] : []
}

export function toMarkdown(draft: AgentDraft) {
  const lines = ['---']
  if (draft.description.trim()) lines.push(`description: ${draft.description.trim().replace(/\n/g, ' ')}`)
  if (draft.icon) lines.push(`icon: ${draft.icon}`)
  if (draft.color) lines.push(`color: ${draft.color}`)
  if (draft.model.trim()) lines.push(`model: ${draft.model.trim()}`)
  if (draft.reasoningEffort !== 'default') lines.push(`reasoning_effort: ${draft.reasoningEffort}`)
  if (draft.thinking) lines.push('thinking: true')
  if (draft.securityMode !== 'default') lines.push(`security_mode: ${draft.securityMode}`)
  if (draft.contextLimit.trim()) lines.push(`context_limit: ${draft.contextLimit.trim()}`)
  if (draft.autoSummarize) lines.push('auto_summarize: true')
  if (!draft.baseInstructions) lines.push('base_instructions: false')
  if (draft.temperature.trim()) lines.push(`temperature: ${draft.temperature.trim()}`)
  if (draft.maxTokens.trim()) lines.push(`max_tokens: ${draft.maxTokens.trim()}`)
  const addList = (key: string, values: string[], includeEmpty = draft.emptyLists.includes(key)) => {
    if (!values.length) { if (includeEmpty) lines.push(`${key}: []`); return }
    lines.push(`${key}:`)
    values.forEach(value => lines.push(`  - ${value}`))
  }
  addList('mcp', draft.mcps)
  if (!draft.inheritSkills) addList('skills', draft.skills, true)
  addList('hooks', draft.hooks)
  addList('rules', draft.rules)
  addList('commands', draft.commands)
  lines.push(...toolLines(draft.tools), '---', '', draft.prompt.trim())
  return lines.join('\n') + '\n'
}

/** Settings changed on an agent's card. null returns one to the default. */
export interface AgentChange {
  icon?: string | null
  color?: string | null
  model?: string | null
  reasoning_effort?: AgentInfo['reasoning_effort'] | null
  security_mode?: Exclude<SecurityMode, 'default'> | null
  tools?: ToolPolicies
}

/** The agent as it will be once the change is saved. */
export function withAgentChange(agent: AgentInfo, change: AgentChange): AgentInfo {
  const apply = (target: Partial<AgentInfo>) => {
    const next: Record<string, unknown> = { ...target, ...change }
    for (const key of Object.keys(change)) if (next[key] === null) delete next[key]
    return next
  }
  if (agent.name !== 'Default') return { ...apply(agent), icon: change.icon === null ? '' : change.icon ?? agent.icon, name: agent.name }
  const { tools, ...rest } = change
  const next = { ...agent, ...rest, profile: apply(agent.profile ?? {}) } as AgentInfo
  if (rest.icon === null) next.icon = ''
  if (rest.color === null) delete next.color
  if (tools) next.tools = Object.keys(tools).length ? tools : agent.ordinary_tools
  return next
}

/** Changes only the given settings of an agent's file; everything else stays as written. */
export function changeAgentMarkdown(content: string, change: AgentChange): string {
  const eol = content.includes('\r\n') ? '\r\n' : '\n'
  const lines = content.split(/\r?\n/)
  const end = lines[0]?.trim() === '---' ? lines.findIndex((line, index) => index > 0 && line.trim() === '---') : -1
  const settings = end > 0 ? lines.slice(1, end) : []
  const body = end > 0 ? lines.slice(end + 1) : ['', ...lines]
  const set = (keys: string[], replacement: string[]) => {
    let at = -1
    for (let index = 0; index < settings.length;) {
      if (!keys.includes(/^([\w-]+)\s*:/.exec(settings[index])?.[1] ?? '')) { index++; continue }
      let last = index + 1
      while (last < settings.length && /^\s+\S/.test(settings[last])) last++
      settings.splice(index, last - index)
      if (at < 0) at = index
    }
    settings.splice(at < 0 ? settings.length : at, 0, ...replacement)
  }
  if (change.icon !== undefined) set(['icon'], change.icon ? [`icon: ${change.icon}`] : [])
  if (change.color !== undefined) set(['color'], change.color ? [`color: ${change.color}`] : [])
  if (change.model !== undefined) set(['model'], change.model ? [`model: ${change.model}`] : [])
  if (change.reasoning_effort !== undefined)
    set(['reasoning_effort', 'thinking'], change.reasoning_effort ? [`reasoning_effort: ${change.reasoning_effort}`, 'thinking: true'] : [])
  if (change.security_mode !== undefined) set(['security_mode'], change.security_mode ? [`security_mode: ${change.security_mode}`] : [])
  if (change.tools) set(['tools', 'permission'], toolLines(change.tools))
  return ['---', ...settings, '---', ...body].join(eol)
}
