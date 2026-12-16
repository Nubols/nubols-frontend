import type { ContentBlock, ToolCallBlock } from '#nubols/hooks/useChat'

/** Tool calls that read the workspace or the web, edit files, or run commands fold into one row. */
export type ToolGroupKind = 'explore' | 'edit' | 'command'

export type ToolRenderItem =
  | { type: 'block'; block: ContentBlock; index: number }
  /**
   * `live`: the run ends with the agent's current action, which the row shows.
   * `entries`: the calls plus the thinking between them, in order, for the expanded group.
   * `thinking`: while the reply streams, the agent is thinking after the run's
   * last call; the group shows it on its current line (see `LiveToolGroup`).
   */
  | { type: 'group'; kind: ToolGroupKind; blocks: ToolCallBlock[]; entries: ContentBlock[]; index: number; live: boolean; thinking?: ContentBlock }

function normalizedName(name: string): string {
  return name.trim().replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[-\s]+/g, '_').toLowerCase()
}

export function toolGroupKind(name: string): ToolGroupKind | null {
  const tool = normalizedName(name)
  if (['read_file', 'search_files', 'list_files', 'web_search', 'web_fetch'].includes(tool)) return 'explore'
  if (tool === 'edit_file' || tool === 'write_file') return 'edit'
  if (['bash', 'shell', 'terminal'].includes(tool)) return 'command'
  return null
}

export function toolCallFailed(result: unknown): boolean {
  if (!result || typeof result !== 'object') return false
  const value = result as Record<string, unknown>
  if (typeof value.error === 'string' && value.error.trim().length > 0) return true
  if (typeof value.exit_code === 'number' && value.exit_code !== 0) return true
  if (typeof value.exitCode === 'number' && value.exitCode !== 0) return true
  return typeof value.status === 'string' && ['error', 'failed', 'failure'].includes(value.status.toLowerCase())
}

/**
 * Folds consecutive explore, edit or command calls into groups. Thinking
 * between two calls of a run stays inside it. Failed reads and edits keep
 * their own rows; failed commands stay in their group (a non-zero exit is
 * routine) and the summary counts them. A finished run of two or more calls
 * is one summary row.
 *
 * In the chat's latest reply (`latest`), until the agent writes text after
 * its last tool call, that call is its current action and its run is `live`
 * (even a run of one): it shows as a summary of the earlier calls with one
 * row for the current call under it (see `splitLiveGroup`). Earlier replies
 * are followed by more text and only fold into summaries.
 *
 * While the reply streams (`streaming`), thinking after a finished last call
 * belongs to its run: the group keeps one summary line and one current line,
 * and the thinking takes the current line instead of adding a row below.
 */
export function groupToolBlocks(blocks: ContentBlock[], latest = true, streaming = false): ToolRenderItem[] {
  let lastTool = -1
  blocks.forEach((block, index) => { if (block.type === 'tool_call') lastTool = index })
  const textAfterLastTool = !latest || (lastTool >= 0 && blocks.slice(lastTool + 1).some(block => block.type === 'text' && block.content.trim()))
  const current = textAfterLastTool ? -1 : lastTool
  const groupable = (block: ContentBlock, index: number): ToolGroupKind | null => {
    if (block.type !== 'tool_call') return null
    const kind = toolGroupKind(block.name)
    if (kind !== 'command' && toolCallFailed(block.result)) return null
    if (block.result === undefined && index !== current) return null
    return kind
  }
  // Thinking summaries (and empty text) between calls don't end a run.
  const between = (block: ContentBlock) => block.type === 'thinking' || (block.type === 'text' && !block.content.trim())

  const items: ToolRenderItem[] = []
  for (let index = 0; index < blocks.length;) {
    const kind = groupable(blocks[index], index)
    let end = index + 1
    while (kind) {
      let next = end
      while (next < blocks.length && between(blocks[next])) next++
      if (next >= blocks.length || groupable(blocks[next], next) !== kind) break
      end = next + 1
    }
    const live = end - 1 === current
    // The agent thinking after the run's finished last call: nothing but
    // thinking (or empty text) follows it.
    let trailing = end
    if (kind && live && streaming && (blocks[end - 1] as ToolCallBlock).result !== undefined)
      while (trailing < blocks.length && between(blocks[trailing])) trailing++
    const thinking = trailing > end && trailing === blocks.length
      ? blocks.slice(end, trailing).findLast(block => block.type === 'thinking')
      : undefined
    if (thinking) end = trailing
    const entries = blocks.slice(index, end)
    const calls = entries.filter((block): block is ToolCallBlock => block.type === 'tool_call')
    if (kind && (calls.length >= 2 || live)) {
      items.push({ type: 'group', kind, blocks: calls, entries, index, live, ...(thinking && { thinking }) })
    } else {
      for (let single = index; single < end; single++) items.push({ type: 'block', block: blocks[single], index: single })
    }
    index = end
  }
  return items
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

function pathOf(block: ToolCallBlock): string {
  const path = block.args.path ?? block.args.file_path ?? block.display?.primary
  return typeof path === 'string' ? path : ''
}

/** What a call works on: the same tool on the same file or pattern is the same target. */
function targetOf(block: ToolCallBlock): string {
  // A search's target is its pattern in its folder: the same pattern in two
  // folders, or two patterns in one, are separate searches.
  if (normalizedName(block.name) === 'search_files') {
    const { pattern, query, path } = block.args
    return `search_files:${JSON.stringify([pattern ?? query ?? '', path ?? ''])}`
  }
  const subject = block.args.path ?? block.args.file_path ?? block.args.pattern ?? block.args.query ?? block.args.url ?? block.display?.primary
  return `${normalizedName(block.name)}:${typeof subject === 'string' ? subject : JSON.stringify(subject ?? '')}`
}

/**
 * A live run as the rows it shows: `earlier` summarises the finished calls,
 * `current` is the agent's latest call. Calls on the current call's target
 * just before it fold into it, so reading or editing the same file again
 * reuses its row instead of adding one.
 */
export function splitLiveGroup(blocks: ToolCallBlock[]): { earlier: ToolCallBlock[]; current: ToolCallBlock } {
  const current = blocks[blocks.length - 1]
  let start = blocks.length - 1
  while (start > 0 && targetOf(blocks[start - 1]) === targetOf(current)) start--
  return { earlier: blocks.slice(0, start), current }
}

/** True when every call is the same tool on the same target: the summary is just that call. */
export function singleTarget(blocks: ToolCallBlock[]): boolean {
  return blocks.every(block => targetOf(block) === targetOf(blocks[0]))
}

const baseName = (path: string) => path.split('/').filter(Boolean).pop() ?? path

/** An edit group's calls by file, in the order the files were first edited. */
export function editsByFile(blocks: ToolCallBlock[]): { path: string; blocks: ToolCallBlock[] }[] {
  const files = new Map<string, ToolCallBlock[]>()
  for (const block of blocks) {
    const path = pathOf(block)
    files.set(path, [...(files.get(path) ?? []), block])
  }
  return [...files].map(([path, edits]) => ({ path, blocks: edits }))
}

/** "Read 3 files, searched 1 pattern" or "Edited selector.cc, commands.cc". */
export function toolGroupSummary(kind: ToolGroupKind, blocks: ToolCallBlock[]): string {
  if (kind === 'command') {
    const commands = blocks.filter(block => normalizedName(block.name) !== 'terminal').length
    const terminal = blocks.length - commands
    const failed = blocks.filter(block => toolCallFailed(block.result)).length
    const parts = [commands && `ran ${plural(commands, 'command')}`, terminal && `used a terminal ${plural(terminal, 'time')}`]
      .filter(Boolean).join(', ')
    return parts.charAt(0).toUpperCase() + parts.slice(1) + (failed ? ` · ${failed} failed` : '')
  }
  if (kind === 'edit') {
    const files = [...new Set(blocks.map(pathOf).filter(Boolean).map(baseName))]
    const shown = files.slice(0, 2).join(', ')
    const more = files.length > 2 ? ` · ${files.length - 2} more` : ''
    return `Edited ${shown || plural(blocks.length, 'file')}${more}`
  }
  const count = (names: string[]) => blocks.filter(block => names.includes(normalizedName(block.name))).length
  const distinct = (names: string[]) => new Set(blocks.filter(block => names.includes(normalizedName(block.name))).map(targetOf)).size
  const parts = [
    distinct(['read_file']) && `read ${plural(distinct(['read_file']), 'file')}`,
    // Every search is its own row, so each counts (a repeat may cover new files).
    count(['search_files']) && `searched ${plural(count(['search_files']), 'pattern')}`,
    distinct(['list_files']) && `listed ${plural(distinct(['list_files']), 'folder')}`,
    distinct(['web_search']) && `searched the web ${plural(distinct(['web_search']), 'time')}`,
    distinct(['web_fetch']) && `fetched ${plural(distinct(['web_fetch']), 'page')}`,
  ].filter(Boolean).join(', ')
  return parts.charAt(0).toUpperCase() + parts.slice(1)
}
