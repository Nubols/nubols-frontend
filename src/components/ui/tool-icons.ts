import { Bot, FileDiff, FilePenLine, FileSearch, FileText, Globe2, List, MessageSquare, Search, Terminal, Wrench, type LucideIcon } from 'lucide-react'
import { capabilityMetadata } from './capability-metadata'

/** The icon of a native tool, in the chat and wherever tools are listed. */
export function toolIconFor(name: string): LucideIcon {
  const normalized = name.trim().replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[-\s]+/g, '_').toLowerCase()
  if (['create_subagent', 'control_subagent', 'update_subagent'].includes(normalized)) return Bot
  if (normalized === 'send_message') return MessageSquare
  if (normalized === 'list_subagents' || normalized === 'list_files' || normalized === 'list_sessions') return List
  if (['bash', 'shell', 'terminal'].includes(normalized)) return Terminal
  if (normalized === 'edit_file' || normalized === 'write_file') return FilePenLine
  if (normalized === 'read_file') return FileText
  if (normalized === 'search_files') return FileSearch
  if (normalized === 'workspace_changes') return FileDiff
  if (normalized === 'load_skill') return capabilityMetadata.skills.icon
  if (normalized === 'load_mcp' || normalized.startsWith('mcp:')) return capabilityMetadata.mcps.icon
  if (normalized.includes('command')) return capabilityMetadata.commands.icon
  if (normalized.includes('hook')) return capabilityMetadata.hooks.icon
  if (normalized.includes('rule') || normalized.includes('instruction')) return capabilityMetadata.rules.icon
  if (normalized === 'web_search') return Search
  if (normalized === 'web_fetch') return Globe2
  return Wrench
}
