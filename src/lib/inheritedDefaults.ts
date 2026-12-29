import type { AgentInfo, ReasoningEffort } from './api'

export function inheritedEffort(agents: AgentInfo[], agentName: string | null): ReasoningEffort {
  const selected = agents.find(agent => agent.name === (agentName ?? 'Default'))
  const globalDefault = agents.find(agent => agent.name === 'Default')
  return selected?.reasoning_effort ?? globalDefault?.reasoning_effort ?? 'medium'
}

export function inheritedModel(agents: AgentInfo[], agentName: string | null): string {
  const selected = agents.find(agent => agent.name === (agentName ?? 'Default'))
  const globalDefault = agents.find(agent => agent.name === 'Default')
  return selected?.model ?? globalDefault?.model ?? ''
}
