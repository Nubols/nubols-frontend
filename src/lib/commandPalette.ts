import type { RuntimeCommand } from './api'

export interface SlashCommandToken {
  start: number
  end: number
  query: string
}

export function slashCommandToken(text: string, cursor: number): SlashCommandToken | null {
  const before = text.slice(0, cursor)
  const match = /(?:^|\s)\/([^\s/]*)$/.exec(before)
  if (!match) return null
  const slash = before.lastIndexOf('/')
  return { start: slash, end: cursor, query: match[1].toLowerCase() }
}

/** Commands the app leaves out of its lists: /fork has a button under each reply. */
export const hiddenAppCommands = new Set(['fork'])

export function matchingCommands(commands: RuntimeCommand[], query: string): RuntimeCommand[] {
  const normalized = query.toLowerCase()
  return commands.filter(command => !hiddenAppCommands.has(command.name) && command.name.toLowerCase().includes(normalized))
}

/**
 * Whether the runtime would run this message as a command instead of sending
 * it to the model: the whole message is one line that starts with a command it
 * knows. A command in the middle of a sentence is only text.
 */
export function isCommandMessage(text: string, commands: readonly RuntimeCommand[]): boolean {
  const line = text.trim()
  if (!line.startsWith('/') || line.includes('\n')) return false
  const name = line.slice(1).split(/\s/, 1)[0]
  return commands.some(command => command.name === name)
}
