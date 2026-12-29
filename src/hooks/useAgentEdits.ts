import { useCallback, useMemo, useRef, useState } from 'react'
import { fetchConfigurationDocument, saveAgent, type AgentInfo } from '#nubols/lib/api'
import type { RuntimeTransport } from '#nubols/runtime/transport'
import { changeAgentMarkdown, draftFromAgent, toMarkdown, withAgentChange, type AgentChange } from '#nubols/lib/agentDocument'

/**
 * Saves changes made on the agent cards at once. The cards show a change right
 * away; changes to one agent are saved one after another, the latest together.
 */
export function useAgentEdits(agents: AgentInfo[], onRefresh: () => Promise<void>, onError: (message: string | null) => void, owner?: RuntimeTransport) {
  const [edits, setEdits] = useState<Record<string, AgentChange>>({})
  const waiting = useRef(new Map<string, AgentChange>())
  const running = useRef(new Set<string>())

  const edit = useCallback(async (agent: AgentInfo, change: AgentChange) => {
    const { name } = agent
    setEdits(current => ({ ...current, [name]: { ...current[name], ...change } }))
    waiting.current.set(name, { ...waiting.current.get(name), ...change })
    if (running.current.has(name)) return
    running.current.add(name)
    onError(null)
    try {
      for (let next = waiting.current.get(name); next; next = waiting.current.get(name)) {
        waiting.current.delete(name)
        const document = await fetchConfigurationDocument('agents', name, undefined, owner)
        // A built-in or inherited agent gets a file of its own on its first change.
        const content = document.exists ? document.content : toMarkdown(draftFromAgent(agent))
        await saveAgent(name, changeAgentMarkdown(content, next), document.revision, owner)
        if (!waiting.current.has(name)) await onRefresh()
      }
    } catch (error) {
      waiting.current.delete(name)
      onError(`Could not save ${name}: ${error instanceof Error ? error.message : String(error)}`)
      await onRefresh()
    } finally {
      running.current.delete(name)
      setEdits(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== name)))
    }
  }, [onRefresh, onError, owner])

  const shown = useMemo(() => agents.map(agent => edits[agent.name] ? withAgentChange(agent, edits[agent.name]) : agent), [agents, edits])
  return { agents: shown, edit }
}
