import { resizeTerminal, runtimeTransport, sendTerminalInput, streamTerminal } from '#nubols/lib/api'
import type { RuntimeTransport } from '#nubols/runtime/transport'

/**
 * A terminal the agent started (a background command, a REPL), to show in the
 * host's terminal panel beside its own shells. `id` changes on every request,
 * so asking again for an open terminal brings its tab forward.
 */
export interface AgentTerminalRequest {
  id: number
  chat: string
  /** The runtime's name for it, like "bash-3". */
  name: string
  /** What it does, in the agent's words or its command. */
  label: string
}

export interface AgentTerminalConnection {
  /** Types into it; ignored unless it takes input. */
  write: (data: string) => void
  /** Sizes it to the view; only a terminal that takes input is resized. */
  resize: (rows: number, columns: number) => void
  close: () => void
}

function decodeBase64(data: string): Uint8Array {
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes
}

/**
 * Follows an agent terminal through the runtime transport: its output from
 * the first byte, then what you type when it takes input. The host draws it.
 * A background command writes bare newlines: draw it with `convertEol`.
 */
export function connectAgentTerminal(chat: string, name: string, events: {
  onStart?: (info: { interactive: boolean }) => void
  onOutput: (data: Uint8Array) => void
  onExit?: (exitCode: number) => void
  onError?: (error: Error) => void
}, /** Its runtime, when that is not the one in use. */ owner: RuntimeTransport = runtimeTransport()): AgentTerminalConnection {
  let interactive = false
  let closed = false
  let size: { rows: number; columns: number } | null = null
  let input = Promise.resolve()
  const stop = streamTerminal(chat, name, {
    onEvent: event => {
      if (closed) return
      if (event.type === 'terminal_start') {
        interactive = event.interactive
        events.onStart?.({ interactive })
        if (interactive && size) void resizeTerminal(chat, name, size.rows, size.columns, owner).catch(() => {})
      } else if (event.type === 'terminal_output') {
        events.onOutput(decodeBase64(event.data))
      } else if (event.type === 'terminal_exit') {
        interactive = false
        events.onExit?.(event.exit_code)
      }
    },
    onDone: () => {},
    onError: error => { if (!closed) events.onError?.(error) },
  }, owner)
  return {
    write: data => {
      if (closed || !interactive) return
      input = input.then(() => sendTerminalInput(chat, name, data, owner))
        .catch(error => { if (!closed) events.onError?.(error instanceof Error ? error : new Error(String(error))) })
    },
    resize: (rows, columns) => {
      size = { rows, columns }
      if (!closed && interactive) void resizeTerminal(chat, name, rows, columns, owner).catch(() => {})
    },
    close: () => { closed = true; stop() },
  }
}
