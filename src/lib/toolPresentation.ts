import type { ToolDisplay, WorkspaceChange } from './api'

export interface DiffLine {
  kind: 'context' | 'add' | 'remove' | 'meta'
  text: string
  oldLine?: number
  newLine?: number
}

function labelFor(name: string): string {
  if (name === 'load_mcp') return 'LoadMCP'
  return name.split(/[_\-\s]+/).filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('') || 'Tool'
}

function normalizedToolName(name: string): string {
  return name.trim().replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[-\s]+/g, '_').toLowerCase()
}

function stringArg(args: Record<string, unknown>, key: string): string {
  const value = args[key]
  if (value === undefined || value === null) return ''
  const rendered = typeof value === 'string' ? value : JSON.stringify(value)
  return rendered.split(/[\r\n]/, 1)[0].slice(0, 96)
}

function commandArg(args: Record<string, unknown>): string {
  const value = args.cmd ?? args.command
  if (value === undefined || value === null) return ''
  const rendered = typeof value === 'string' ? value : JSON.stringify(value)
  return rendered
    .replace(/\r?\n/g, '; ')
    .replace(/[ \t]+/g, ' ')
    .replace(/;\s*;/g, ';')
    .trim()
}

/** The full command of a bash call, as written (line breaks kept). */
export function commandText(args: Record<string, unknown>): string {
  const value = args.cmd ?? args.command
  if (value === undefined || value === null) return ''
  return (typeof value === 'string' ? value : JSON.stringify(value)).trim()
}

/** The agent's plain-words label for a command ("Run the unit tests"), if it gave one. */
export function commandDescription(name: string, args: Record<string, unknown>): string {
  const normalized = normalizedToolName(name)
  if (normalized !== 'bash' && normalized !== 'shell') return ''
  return typeof args.description === 'string' ? args.description.replace(/\s+/g, ' ').trim() : ''
}

/**
 * True when a row's label is the shell command itself (no description), so
 * it reads in the code font. Other command tools, such as reading a
 * terminal, have sentence labels in the normal font.
 */
export function labelIsCommandText(name: string, args: Record<string, unknown>): boolean {
  const normalized = normalizedToolName(name)
  return (normalized === 'bash' || normalized === 'shell') && !commandDescription(name, args)
}

/**
 * The part of a command worth reading in one line: leading setup (`cd dir &&`,
 * `source env &&`, `export A=b;`) is dropped. The full command shows when
 * the row is opened.
 */
export function commandSummary(command: string): string {
  const setup = /^(?:cd|source|\.|export|unset|set)\s+[^;&|]*?\s*(?:&&|;)\s*/
  let rest = command.trim()
  for (let previous = ''; previous !== rest && setup.test(rest);) { previous = rest; rest = rest.replace(setup, '') }
  return rest || command.trim()
}

function listTarget(args: Record<string, unknown>): string {
  const path = stringArg(args, 'path') || '.'
  const glob = stringArg(args, 'glob')
  if (!glob || glob === '*') return path
  if (path === '.') return glob
  return `${path.replace(/[\\/]$/, '')}/${glob}`
}

export function fallbackToolDisplay(
  name: string,
  args: Record<string, unknown>,
): ToolDisplay {
  const normalized = normalizedToolName(name)
  let primary = ''
  if (normalized === 'list_files') primary = listTarget(args)
  else if (normalized === 'workspace_changes') {
    primary = stringArg(args, 'action')
    const id = stringArg(args, 'change_id')
    if (id) primary += `:${id}`
  }
  else if (normalized === 'bash' || normalized === 'shell') primary = commandArg(args)
  else if (['read_file', 'edit_file', 'write_file'].includes(normalized)) primary = stringArg(args, 'path')
  else if (normalized === 'load_skill' || normalized === 'load_mcp') primary = stringArg(args, 'name')
  else {
    for (const key of ['path', 'query', 'url', 'name', 'cmd', 'pattern']) {
      primary = stringArg(args, key)
      if (primary) break
    }
  }

  let kind: ToolDisplay['kind'] = 'json'
  if (normalized === 'bash' || normalized === 'shell') kind = 'command'
  else if (normalized === 'edit_file' || normalized === 'write_file') kind = 'edit'
  else if (normalized === 'list_files') kind = 'list'
  else if (['read_file', 'load_skill', 'load_mcp'].includes(normalized)) kind = 'silent'
  return { label: labelFor(name), primary, kind }
}

export type ToolActivityState = 'running' | 'complete' | 'failed'

export function toolActivityDescription(
  name: string,
  args: Record<string, unknown>,
  state: ToolActivityState,
  result?: Record<string, unknown>,
): string {
  const normalized = normalizedToolName(name)
  // A command or terminal that returned while its process keeps running.
  const stillRunning = state === 'complete' && result?.running === true
  const running = state === 'running'
  const failed = state === 'failed'
  const prefix = (active: string, complete: string, failure: string) =>
    failed ? failure : running ? active : complete
  const withTarget = (verb: string, target: string) => target ? `${verb}: ${target}` : verb

  if (normalized === 'bash' || normalized === 'shell') {
    // The terminal icon already says it is a command; the row is the agent's
    // description of it, or else the command itself. Opening the row shows the command.
    const command = commandDescription(name, args) || commandSummary(commandArg(args))
    if (stillRunning) return withTarget('Running in background', command)
    return command || prefix('Running command', 'Ran command', 'Command failed')
  }
  if (normalized === 'terminal') {
    const terminal = stringArg(args, 'name') || (typeof result?.terminal === 'string' ? result.terminal : '')
    switch (stringArg(args, 'action')) {
      case 'start':
        if (stillRunning) return withTarget('Running in terminal', terminal || commandArg(args))
        return withTarget(prefix('Starting terminal', 'Ran in terminal', 'Could not start terminal'), terminal || commandArg(args))
      case 'send':
        return withTarget(prefix('Typing in terminal', 'Typed in terminal', 'Could not type in terminal'), terminal)
      case 'read':
        return withTarget(prefix('Reading terminal', 'Read terminal', 'Could not read terminal'), terminal)
      case 'list':
        return prefix('Listing terminals', 'Listed terminals', 'Could not list terminals')
      case 'close':
        return withTarget(prefix('Closing terminal', 'Closed terminal', 'Could not close terminal'), terminal)
    }
  }
  if (normalized === 'create_subagent') {
    return withTarget(prefix('Creating subagent', 'Created subagent', 'Could not create subagent'), stringArg(args, 'name') || stringArg(args, 'task'))
  }
  if (normalized === 'control_subagent') {
    return withTarget(prefix('Controlling subagent', 'Controlled subagent', 'Could not control subagent'), stringArg(args, 'name') || stringArg(args, 'id'))
  }
  if (normalized === 'update_subagent') {
    return withTarget(prefix('Updating subagent', 'Updated subagent', 'Could not update subagent'), stringArg(args, 'name') || stringArg(args, 'id'))
  }
  if (normalized === 'send_message') {
    return withTarget(prefix('Sending message', 'Sent message', 'Could not send message'), (typeof result?.title === 'string' ? result.title : stringArg(args, 'session')))
  }
  if (normalized === 'list_sessions') {
    return prefix('Listing sessions', 'Listed sessions', 'Could not list sessions')
  }
  if (normalized === 'list_subagents') {
    return prefix('Listing subagents', 'Listed subagents', 'Could not list subagents')
  }
  if (normalized === 'list_files') {
    return withTarget(prefix('Listing files', 'Listed files', 'Could not list files'), listTarget(args))
  }
  if (normalized === 'read_file') {
    return withTarget(prefix('Reading file', 'Read file', 'Could not read file'), stringArg(args, 'path'))
  }
  if (normalized === 'edit_file' || normalized === 'write_file') {
    return withTarget(prefix('Editing file', 'Edited file', 'Could not edit file'), stringArg(args, 'path'))
  }
  if (normalized === 'search_files') {
    return withTarget(prefix('Searching files', 'Searched files', 'Could not search files'), stringArg(args, 'pattern') || stringArg(args, 'query'))
  }
  if (normalized === 'workspace_changes') {
    return prefix('Reviewing workspace changes', 'Reviewed workspace changes', 'Could not review workspace changes')
  }
  if (normalized === 'load_skill') {
    return withTarget(prefix('Loading skill', 'Loaded skill', 'Could not load skill'), stringArg(args, 'name'))
  }
  if (normalized === 'load_mcp') {
    return withTarget(prefix('Connecting MCP', 'Connected MCP', 'Could not connect MCP'), stringArg(args, 'name'))
  }
  if (normalized === 'web_fetch') {
    return withTarget(prefix('Fetching page', 'Fetched page', 'Could not fetch page'), stringArg(args, 'url'))
  }
  if (normalized === 'web_search') {
    return withTarget(prefix('Searching the web', 'Searched the web', 'Web search failed'), stringArg(args, 'query'))
  }
  if (normalized.startsWith('mcp:')) {
    return withTarget(prefix('Calling MCP tool', 'Called MCP tool', 'MCP tool failed'), name.slice(4))
  }

  const display = fallbackToolDisplay(name, args)
  const tool = display.label.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
  return withTarget(prefix(`Running ${tool}`, `Finished ${tool}`, `${display.label} failed`), display.primary)
}

export function changeFromResult(result?: Record<string, unknown>): WorkspaceChange | null {
  const value = result?.change
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const change = value as WorkspaceChange
  return typeof change.id === 'string' ? change : null
}

export function parseUnifiedDiff(patch: string): DiffLine[] {
  const output: DiffLine[] = []
  let oldLine = 0
  let newLine = 0
  let inHunk = false

  for (const line of patch.split('\n')) {
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
    if (header) {
      oldLine = Number(header[1])
      newLine = Number(header[2])
      inHunk = true
      if (output.length > 0) output.push({ kind: 'meta', text: '…' })
      continue
    }
    if (!inHunk || line.startsWith('\\ No newline at end of file')) continue
    if (line.startsWith('+')) {
      output.push({ kind: 'add', text: line.slice(1), newLine: newLine++ })
    } else if (line.startsWith('-')) {
      output.push({ kind: 'remove', text: line.slice(1), oldLine: oldLine++ })
    } else if (line.startsWith(' ')) {
      output.push({ kind: 'context', text: line.slice(1), oldLine: oldLine++, newLine: newLine++ })
    }
  }
  return output
}

// Compatibility for edits saved before the backend change ledger existed.
export function legacyEditDiff(args: Record<string, unknown>): DiffLine[] {
  const oldLines = typeof args.old_text === 'string' ? args.old_text.split(/\r?\n/) : []
  const newLines = typeof args.new_text === 'string' ? args.new_text.split(/\r?\n/) : []
  if (oldLines.at(-1) === '') oldLines.pop()
  if (newLines.at(-1) === '') newLines.pop()
  // Keep unchanged edges out of the quadratic comparison. Large replacements
  // use a coarse remove/add diff rather than allocating an unbounded LCS table.
  let prefix = 0
  while (prefix < oldLines.length && prefix < newLines.length && oldLines[prefix] === newLines[prefix]) prefix++
  let oldEnd = oldLines.length, newEnd = newLines.length
  while (oldEnd > prefix && newEnd > prefix && oldLines[oldEnd - 1] === newLines[newEnd - 1]) { oldEnd--; newEnd-- }
  const before = oldLines.slice(prefix, oldEnd)
  const after = newLines.slice(prefix, newEnd)
  const output: DiffLine[] = oldLines.slice(0, prefix).map((text, index) => ({
    kind: 'context', text, oldLine: index + 1, newLine: index + 1,
  }))
  let oldLine = prefix + 1, newLine = prefix + 1
  if ((before.length + 1) * (after.length + 1) > 250_000) {
    for (const text of before) output.push({ kind: 'remove', text, oldLine: oldLine++ })
    for (const text of after) output.push({ kind: 'add', text, newLine: newLine++ })
  } else {
    const table = Array.from({ length: before.length + 1 }, () =>
      Array<number>(after.length + 1).fill(0))
    for (let i = before.length - 1; i >= 0; i--)
      for (let j = after.length - 1; j >= 0; j--)
        table[i][j] = before[i] === after[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1])

    let i = 0, j = 0
    while (i < before.length || j < after.length) {
      if (i < before.length && j < after.length && before[i] === after[j]) {
        output.push({ kind: 'context', text: before[i], oldLine: oldLine++, newLine: newLine++ })
        i++; j++
      } else if (j < after.length && (i === before.length || table[i][j + 1] > table[i + 1][j])) {
        output.push({ kind: 'add', text: after[j++], newLine: newLine++ })
      } else {
        output.push({ kind: 'remove', text: before[i++], oldLine: oldLine++ })
      }
    }
  }
  for (const text of oldLines.slice(oldEnd)) output.push({ kind: 'context', text, oldLine: oldLine++, newLine: newLine++ })
  return output
}


/** A rule refresh postpones execution; it is not a tool failure. */
export function isRulesDeferral(result: unknown): boolean {
  if (!result || typeof result !== 'object') return false
  const value = result as Record<string, unknown>
  return value.deferred === true && value.status === 'rules_changed'
}
