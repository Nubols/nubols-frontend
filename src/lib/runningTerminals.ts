import type { TerminalItem } from './api'

/** What a terminal does, in a line: its description, else its command's first line, else "shell". */
export function terminalLabel(terminal: Pick<TerminalItem, 'command' | 'description'>): string {
  const description = terminal.description?.trim()
  if (description) return description
  const command = terminal.command.trim().split('\n')[0]?.trim()
  return command || 'shell'
}

/** The running-terminals group's accessible name: "1 terminal running · Run the unit tests", "2 terminals running". */
export function runningTerminalsSummary(terminals: TerminalItem[]): string {
  if (terminals.length === 0) return ''
  if (terminals.length === 1) return `1 terminal running · ${terminalLabel(terminals[0])}`
  return `${terminals.length} terminals running`
}

/** How long it has run: "12s", "3m 4s", "1h 5m". */
export function runningTime(startedAtMs: number, nowMs: number): string {
  const seconds = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000))
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
}

/** The same with every unit: "12s", "3m 4s", "3h 1m 12s". */
export function elapsedTime(startedAtMs: number, nowMs: number): string {
  const seconds = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000))
  if (seconds < 3600) return runningTime(startedAtMs, nowMs)
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m ${seconds % 60}s`
}
