import { formatName } from '../components/layout/formatName'
import type { SystemPromptPart, SystemPromptPayload } from './api'

export interface PromptSection {
  id: string
  kind: string
  title: string
  /** What tells it apart from the others: its folder, or what it holds. */
  detail: string
  text: string
  language: 'markdown' | 'json'
}

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1)
const folder = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), 0))

function describe({ kind, name, path }: SystemPromptPart): Pick<PromptSection, 'title' | 'detail'> {
  switch (kind) {
    case 'instructions': return { title: `${formatName(name)} instructions`, detail: folder(path) }
    case 'agent': return { title: `${formatName(name)} agent`, detail: folder(path) }
    case 'session': return { title: name, detail: 'Working directory and security mode' }
    case 'mcps': case 'skills': return { title: name, detail: 'What the agent can load' }
    default: return { title: path ? fileName(path) : name, detail: folder(path) }
  }
}

/** The system prompt as the sections the panel lists. */
export function contextSections({ parts, system_prompt }: SystemPromptPayload): PromptSection[] {
  if (!parts?.length) return [{ id: 'prompt', kind: 'instructions', title: 'System prompt', detail: '', text: system_prompt.trim(), language: 'markdown' }]
  return parts.map((part, index) => ({
    id: `${index}:${part.kind}:${part.path || part.name}`, kind: part.kind, ...describe(part), text: part.text.trim(), language: 'markdown',
  }))
}

export function toolSections(tools: unknown[]): PromptSection[] {
  return tools.map((tool, index) => {
    const { name, description } = (tool && typeof tool === 'object' ? tool : {}) as { name?: unknown; description?: unknown }
    const title = typeof name === 'string' && name ? name : `Tool ${index + 1}`
    return {
      id: `tool:${index}:${title}`, kind: 'tool', title,
      detail: typeof description === 'string' ? description.trim().split('\n')[0] : '',
      text: JSON.stringify(tool, null, 2), language: 'json',
    }
  })
}

export const lineCount = (text: string) => text.split('\n').length
