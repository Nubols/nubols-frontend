import { createContext } from 'react'
import type { ToolCallBlock } from '../hooks/useChat'
import type { TerminalItem } from './api'

/** The open chat's running terminals. */
export const RunningTerminalsContext = createContext<TerminalItem[]>([])

/** The terminal a finished tool call left running, while it still runs. */
export function terminalLeftRunning(call: Pick<ToolCallBlock, 'name' | 'args' | 'result' | 'startedAtMs'>, terminals: TerminalItem[]): TerminalItem | undefined {
  if (call.result?.running !== true || (call.name === 'terminal' && call.args.action !== 'start')) return undefined
  // A closed terminal's name can be used again: the command and time tell them apart.
  return terminals.find(item => item.running && item.name === call.result?.terminal
    && (call.name !== 'terminal' || item.command === (call.args.command ?? ''))
    && item.started_at_ms >= (call.startedAtMs ?? 0) - 2000)
}
