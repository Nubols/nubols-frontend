import { useLayoutEffect, useMemo, useState, useCallback, useRef, useEffect } from 'react'
import { useChatWindow } from './useChatWindow'
import { onAppResume } from '#nubols/runtime/appResume'
import { REPLAY_WINDOW_MS } from '#nubols/lib/streamReveal'
import { noteOutline } from '#nubols/lib/chatOutline'
import { tailCut } from '#nubols/lib/chatWindow'
import { fetchChatPage, openChatPage, streamMessage, streamHookEvents, respondInput, reconnectStream, cancelChat, cancelRun, fetchQueue, fetchTerminals, stopTerminal, enqueueMessage, runtimeTransport, removeQueuedMessage, steerQueuedMessage, type ChatPage, type CommandOutputItem, type QueueItem, type TerminalItem, type ReasoningEffort, type RunInfo, type SecurityMode, type Message, type SSEEvent, type ToolDisplay } from '#nubols/lib/api'

// ── Content block types ───────────────────────────────────────────────────────

export interface TextBlock {
  type: 'text'
  content: string
}

export interface ThinkingBlock {
  type: 'thinking'
  content: string
}

export interface ToolCallBlock {
  type: 'tool_call'
  id?: string
  itemId?: string
  name: string
  args: Record<string, unknown>
  result?: Record<string, unknown>
  display?: ToolDisplay
  startedAtMs?: number
}

export interface CompactionBlock {
  type: 'compaction'
  content: string
}

/** A background terminal or a subagent finished: one line, not a hook or a message. */
export interface NoticeBlock {
  type: 'notice'
  ok: boolean
  content: string
  /** What finished: "terminal" or "subagent". */
  event?: string
}

/** After an error only the user can fix: the way to the provider's settings. */
export interface ProviderSetupBlock {
  type: 'provider_setup'
  provider: string
}

export type ContentBlock = TextBlock | ThinkingBlock | ToolCallBlock | CompactionBlock | NoticeBlock | ProviderSetupBlock

function noticeBlock(message: Message): NoticeBlock {
  if (message.event === 'message' || message.source?.startsWith('message:')) {
    const content = message.content ?? ''
    const header = /^Message from session "([^"]+)"\n/.exec(content)
    const title = message.sender_title ?? header?.[1]
    const body = message.display_content ?? content.replace(/^Message from session "[^"]+"\n/, '').replace(/\n\nSent by session "[^"]+"\. If you have the send_message tool,[\s\S]*$/, '')
    return { type: 'notice', ok: true, event: 'message', content: `Message from ${title ?? 'another session'}
${body}` }
  }
  return { type: 'notice', ok: message.ok ?? message.exit_code === 0, content: message.content ?? '', event: message.event }
}

export interface ChatMessage {
  /** Shown while a reply has no content yet, in place of "Thinking": the
   *  slash command it waits on. */
  pendingCommand?: string
  /** A user message that joined a running turn: it does not start a new turn. */
  steered?: boolean
  /** Shown on Steer, before the running turn confirms it took the message. */
  steerPending?: boolean
  /** Persisted final reply anchor when retaining an execution-ordered live turn. */
  forkContent?: string
  forkCreatedAtMs?: number
  requestId?: string
  historyStartIndex?: number
  historyEndIndex?: number
  historyRevision?: string
  id: string
  role: 'user' | 'assistant' | 'event' | 'command'
  commandInput?: boolean
  command?: string
  commandResult?: { format: 'text' | 'help' | 'context' | 'usage' | 'config'; content: string; data: Record<string, unknown>; output?: CommandOutputItem[] }
  hook?: string
  trigger?: string
  event?: string
  blocks: ContentBlock[]
  streaming?: boolean
  /** A live reply as it was when the chat was left: shown until the runtime's own rows arrive. */
  cachedLive?: boolean
  /** After a reconnect: text arriving before this performance.now() time is a replay and shows without fading. */
  replayUntilMs?: number
  queued?: boolean
  stopped?: boolean
  createdAtMs?: number
  completedAtMs?: number
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** The chat's event log, for the e2e playground's "Copy log" button: every
 *  chat event and every change of the row a run writes to, with timestamps.
 *  It records only when a host switched it on (window.__chatLog = []). */
/** How long the run catalog must show no run before a run counts as ended. */
const RUN_END_SETTLE_MS = 1500

/** The longest a kept turn covers its replay, should the replay never match it. */
const HOLD_REPLAY_MS = 6000

const hm = (...entry: unknown[]) => {
  if (typeof window === 'undefined') return
  ;(window as unknown as { __chatLog?: unknown[][] }).__chatLog?.push([...entry, Math.round(performance.now())])
}

export function chatMessagesFromHistory(msgs: import("#nubols/lib/api").Message[]): ChatMessage[] {
  // Merge standalone {role:"thinking"} entries into the following assistant message.
  const merged: typeof msgs = []
  for (let i = 0; i < msgs.length; i++) {
    if (msgs[i].role === 'thinking' && i + 1 < msgs.length && msgs[i + 1].role === 'assistant') {
      merged.push({ ...msgs[i + 1], thinking: msgs[i].content })
      i++
    } else if (msgs[i].role !== 'thinking') {
      merged.push(msgs[i])
    }
  }
  return joinRunSteps(merged.map(m => {
    const blocks: ContentBlock[] = []
    if (m.role === 'event' && m.event === 'run_error') {
      // Why a run stopped (a provider's quota error, a budget): shown as the
      // run's reply, like the live error.
      blocks.push({ type: 'text', content: `**Error:** ${m.content ?? ''}` })
      if (m.provider_setup) blocks.push({ type: 'provider_setup', provider: m.provider_setup })
    } else if (m.role === 'event') {
      if (m.event === 'compaction') {
        blocks.push({ type: 'compaction', content: m.content || 'Text compacted' })
      } else if (m.event === 'terminal' || m.event === 'subagent' || m.event === 'message' || m.source?.startsWith('message:')) {
        blocks.push(noticeBlock(m))
      } else {
        const stripped = m.content?.replace(/^\[Event:[^\]]*\]\s*/, '').trim()
        if (stripped) blocks.push({ type: 'text', content: stripped })
      }
    } else {
      if (m.thinking) blocks.push({ type: 'thinking', content: m.thinking })
      // Old steered messages keep the harness preamble in content.
      const content = m.role === 'user' && m.display_content !== undefined ? m.display_content : m.content
      if (content)  blocks.push({ type: 'text',     content })
    }
    m.tool_calls?.forEach(tc => blocks.push({
      type:   'tool_call',
      id:     tc.id,
      itemId: tc.item_id,
      name:   tc.name,
      args:   tc.args,
      result: tc.result,
      display: tc.display,
      startedAtMs: tc.created_at_ms,
    }))
    const role = m.role === 'assistant' || m.event === 'run_error' ? 'assistant' : m.role === 'event' ? 'event' : m.role === 'command' ? 'command' : 'user'
    return {
      id: uid(), role, hook: m.hook, trigger: m.source, event: m.event,
      historyStartIndex: m.history_start_index, historyEndIndex: m.history_end_index, historyRevision: m.history_revision,
      requestId: m.request_id,
      commandInput: m.command_input, command: m.command,
      commandResult: m.role === 'command' ? { format: m.format ?? 'text', content: m.content, data: m.data ?? {}, output: m.output } : undefined,
      stopped: m.stopped, steered: m.steered || undefined, blocks,
      createdAtMs: m.created_at_ms,
      completedAtMs: m.completed_at_ms,
    }
  }))
}

/** History keeps each model step of a run as its own reply; the live stream
 *  shows them as one. A reply that ends in tool calls is joined with the one
 *  that continues it, so a reload (or the saved copy replacing the live one)
 *  shows the same rows, spaced the same way. */
function joinRunSteps(messages: ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = []
  for (const message of messages) {
    const previous = out[out.length - 1]
    if (message.role === 'assistant' && previous?.role === 'assistant' && !previous.stopped &&
        previous.blocks[previous.blocks.length - 1]?.type === 'tool_call') {
      out[out.length - 1] = {
        ...previous,
        blocks: [...previous.blocks, ...message.blocks],
        historyEndIndex: message.historyEndIndex ?? previous.historyEndIndex,
        completedAtMs: message.completedAtMs ?? previous.completedAtMs,
        stopped: message.stopped,
      }
      continue
    }
    out.push(message)
  }
  return out
}

/** A command's row holds its result beside the blocks, which only the saved copy fills. */
function sameContent(shown: ChatMessage, saved: ChatMessage): boolean {
  if (saved.role === 'command') return shown.command === saved.command && shown.commandResult?.content === saved.commandResult?.content
  return JSON.stringify(shown.blocks) === JSON.stringify(saved.blocks)
}

/** Refresh durable metadata without remounting rows already shown by a live stream. */
export function reconcileChatHistory(previous: ChatMessage[], history: import('#nubols/lib/api').Message[], liveAssistantId?: string | null): ChatMessage[] {
  const saved = chatMessagesFromHistory(history)
  const used = new Set<string>()
  const live = previous.find(message => message.id === liveAssistantId)
  const lastAssistant = saved.findLastIndex(message => message.role === 'assistant')
  const liveUser = previous.slice(0, previous.findIndex(message => message === live)).findLast(message => message.role === 'user')
  const savedUser = saved.slice(0, lastAssistant).findLast(message => message.role === 'user')
  const sameTurn = liveUser && savedUser && (liveUser.requestId
    ? liveUser.requestId === savedUser.requestId
    : JSON.stringify(liveUser.blocks) === JSON.stringify(savedUser.blocks))
  // Streaming blocks are already presented in execution order. Replacing them
  // with HTTP's grouped tool records remounts open cards and replays entrances.
  // Attach only the durable fork anchor, retaining the live presentation.
  if (sameTurn && live?.role === 'assistant' && lastAssistant >= 0) {
    const anchor = saved[lastAssistant]
    return withoutCachedLive(previous).map(message => message.id !== live.id ? message : {
      ...message, streaming: false,
      historyStartIndex: anchor.historyStartIndex, historyEndIndex: anchor.historyEndIndex, historyRevision: anchor.historyRevision,
      forkContent: anchor.blocks.filter(block => block.type === 'text').map(block => block.content).join('\n\n'),
      forkCreatedAtMs: anchor.createdAtMs,
    })
  }
  return saved.map((message, index) => {
    const old = (index === lastAssistant && sameTurn && live?.role === 'assistant' && !used.has(live.id) ? live : undefined)
      ?? previous.find(candidate => !used.has(candidate.id) && candidate.role === message.role &&
      candidate.historyStartIndex !== undefined && candidate.historyStartIndex === message.historyStartIndex &&
      (candidate.forkCreatedAtMs ?? candidate.createdAtMs) === message.createdAtMs && candidate.requestId === message.requestId)
      ?? previous.find(candidate => !used.has(candidate.id) && candidate.historyStartIndex === undefined &&
        candidate.role === message.role && sameContent(candidate, message))
    if (!old) return message
    used.add(old.id)
    return { ...message, id: old.id }
  })
}

/**
 * Reconciles the latest page of history (see `fetchChatPage`) with the rows on
 * screen. Older rows already loaded, before the page, are kept as they are;
 * the rest is reconciled with the page like a full history. A rewritten
 * history drops the older rows: they may no longer match.
 */
export function reconcileChatWindow(previous: ChatMessage[], page: import('#nubols/lib/api').ChatPage, liveAssistantId?: string | null): ChatMessage[] {
  const firstIndex = page.firstIndex
  if (firstIndex === undefined || !page.hasMore) return reconcileChatHistory(previous, page.messages, liveAssistantId)
  let split = 0
  while (split < previous.length && previous[split].historyStartIndex !== undefined && previous[split].historyStartIndex! < firstIndex) split++
  const older = previous.slice(0, split)
  // Every row is older than the page: the chat went on by more than a page
  // while it was away. The messages between are missing, so start from the page.
  if (split > 0 && split === withoutCachedLive(previous).length) return reconcileChatHistory([], page.messages, liveAssistantId)
  if (older.length && !continues(previous, page))
    return reconcileChatHistory(previous.slice(split), page.messages, liveAssistantId)
  return [...older, ...reconcileChatHistory(previous.slice(split), page.messages, liveAssistantId)]
}

/**
 * The history up to the page is the one the rows came from. Its revision
 * changes with every message added, so the page's first row settles it: where
 * it was, from the same moment.
 */
function continues(rows: ChatMessage[], page: import('#nubols/lib/api').ChatPage): boolean {
  if (rows.every(row => row.historyRevision === undefined || page.revision === undefined || row.historyRevision === page.revision)) return true
  const first = page.messages[0]
  return rows.some(row => row.historyStartIndex !== undefined && row.historyStartIndex === first?.history_start_index &&
    row.role === first.role && row.createdAtMs !== undefined && row.createdAtMs === first.created_at_ms)
}

/** Drops the reply kept from the last visit, once the chat's real rows arrive. */
function withoutCachedLive(rows: ChatMessage[]): ChatMessage[] {
  return rows.some(row => row.cachedLive) ? rows.filter(row => !row.cachedLive) : rows
}

/**
 * Where the turn left running on the last visit starts: the rows at the end
 * that history has not numbered yet. -1 when no such turn is on screen.
 */
function keptTurnStart(rows: ChatMessage[]): number {
  if (!rows.some(row => row.cachedLive)) return -1
  return unsavedStart(rows)
}

function unsavedStart(rows: ChatMessage[]): number {
  let start = rows.length
  while (start > 0 && rows[start - 1].historyStartIndex === undefined) start--
  return start
}

/** Drops the whole turn kept from the last visit, as its replay begins. */
function withoutKeptTurn(rows: ChatMessage[]): ChatMessage[] {
  const start = keptTurnStart(rows)
  return start < 0 ? rows : rows.slice(0, start)
}

/** How much of a turn is on screen, to tell when a replay has caught up. */
function turnSize(rows: ChatMessage[]): number {
  let size = 0
  for (const row of rows) for (const block of row.blocks) {
    if (block.type === 'text') size += block.content.length
    else if (block.type === 'tool_call') size += block.result === undefined ? 1 : 2
  }
  return size
}

/**
 * The saved page arrived for a chat whose turn was left running. Its saved
 * copy only holds the finished steps, so the turn stays as it was seen until
 * the runtime replays it. Null when the chat moved on to another turn.
 */
export function keepRunningTurn(rows: ChatMessage[], page: import('#nubols/lib/api').ChatPage): ChatMessage[] | null {
  const start = keptTurnStart(rows)
  if (start < 0) return null
  const before = rows.slice(0, start)
  const turn = rows.slice(start)
  const last = before.at(-1)?.historyStartIndex ?? -1
  const revision = before.at(-1)?.historyRevision
  if (revision !== undefined && page.revision !== undefined && revision !== page.revision) return null
  const started = turn.find(row => row.role === 'user' && !row.steered)
  const movedOn = chatMessagesFromHistory(page.messages).some(row => row.role === 'user' && !row.steered &&
    (row.historyStartIndex ?? -1) > last && !(started && messageText(started) === messageText(row)))
  if (movedOn) return null
  const saved = reconcileChatWindow(before, page).filter(row => row.historyStartIndex !== undefined && row.historyStartIndex <= last)
  return [...(saved.length ? saved : before), ...turn]
}

/**
 * A running turn saves its progress to history after every step, and a
 * stream that rejoins it replays the turn from its start. Drops the saved
 * copy of that turn, so it shows once, as the live rows (`liveIds`).
 *
 * The turn's saved rows start at the row matching the first live row (a
 * hook's event row, or a background notice). For a turn the user started
 * (`userTurn`), it begins after the last saved user message.
 */
export function dropSavedRunRows(rows: ChatMessage[], liveIds: ReadonlyArray<string | null | undefined>, userTurn = false): ChatMessage[] {
  const live = new Set(liveIds.filter((id): id is string => Boolean(id)))
  const firstLive = rows.find(row => live.has(row.id))
  if (!firstLive) return rows
  const firstLiveIndex = rows.indexOf(firstLive)
  const notice = firstLive.blocks[0]?.type === 'notice' ? firstLive.blocks[0].content : undefined
  const sameStart = (row: ChatMessage) => firstLive.role === 'event' && !notice
    ? row.role === 'event' && row.hook === firstLive.hook && JSON.stringify(row.blocks) === JSON.stringify(firstLive.blocks)
    : notice !== undefined
      ? row.blocks.some(block => block.type === 'notice' && block.content === notice)
      : false
  let start = -1
  for (let index = firstLiveIndex - 1; index >= 0; index--) {
    if (live.has(rows[index].id)) continue
    if (notice !== undefined || firstLive.role === 'event') {
      if (sameStart(rows[index])) { start = index; break }
    } else if (userTurn && rows[index].role === 'user' && !rows[index].steered) {
      start = index + 1
      break
    }
  }
  if (start < 0) return rows
  return rows.filter((row, index) => index < start || live.has(row.id) || (index > firstLiveIndex && row.role === 'user'))
}

const NO_QUEUE: QueueItem[] = []
const NO_TERMINALS: TerminalItem[] = []

function uid() { return Math.random().toString(36).slice(2) }

function appendToLastOfType<T extends ContentBlock>(
  blocks: ContentBlock[],
  type: T['type'],
  extra: string,
  make: () => T,
): ContentBlock[] {
  const copy = [...blocks]
  const last = copy[copy.length - 1]
  if (last?.type === type) {
    copy[copy.length - 1] = { ...last, content: (last as TextBlock | ThinkingBlock).content + extra } as T
  } else {
    copy.push(make())
  }
  return copy
}

function applyContentEvent(blocks: ContentBlock[], event: SSEEvent): ContentBlock[] {
  switch (event.type) {
    case 'text': {
      // Why a run failed, labelled for terminals: written as it is once saved.
      const text = /^\[error\] [^]*\n$/.test(event.content) ? event.content.replace('[error]', '\n\n**Error:**') : event.content
      const shown = appendToLastOfType<TextBlock>(blocks, 'text', text, () => ({ type: 'text', content: text }))
      return event.provider_setup ? [...shown, { type: 'provider_setup', provider: event.provider_setup }] : shown
    }
    case 'thinking':
      return appendToLastOfType<ThinkingBlock>(blocks, 'thinking', event.content, () => ({ type: 'thinking', content: event.content }))
    case 'tool_call':
      return [...blocks, {
        type: 'tool_call', id: event.id, itemId: event.item_id,
        name: event.name, args: event.args, display: event.display, startedAtMs: event.created_at_ms ?? Date.now(),
      }]
    case 'tool_result': {
      const copy = [...blocks]
      const idx = [...copy].reverse().findIndex(
        b => b.type === 'tool_call' && !(b as ToolCallBlock).result &&
          (event.id ? (b as ToolCallBlock).id === event.id : (b as ToolCallBlock).name === event.name)
      )
      if (idx !== -1) {
        const ri = copy.length - 1 - idx
        copy[ri] = { ...copy[ri], result: event.result, display: event.display ?? (copy[ri] as ToolCallBlock).display } as ToolCallBlock
      }
      return copy
    }
    case 'compaction':
      return [...blocks, { type: 'compaction', content: event.content }]
    case 'notice':
      return [...blocks, noticeBlock(event.message)]
    default: return blocks
  }
}

/** A steered message joined the running turn: what the reply showed so far
 *  stays above it, the user's message follows, and the reply continues below
 *  under the same id so the stream keeps updating it. */
export function applySteeredEvent(messages: ChatMessage[], assistantId: string, message: import('#nubols/lib/api').Message): ChatMessage[] {
  // Already shown when the user pressed Steer: the turn confirms it.
  const shown = messages.findIndex(candidate => candidate.steerPending && messageText(candidate) === message.content)
  if (shown >= 0) return messages.flatMap((candidate, index) => {
    // The cut answer above it got no text after all: no blank bubble.
    if (index === shown - 1 && candidate.role === 'assistant' && candidate.blocks.length === 0) return []
    return index !== shown ? [candidate]
      : [{ ...candidate, steerPending: undefined, createdAtMs: message.created_at_ms ?? candidate.createdAtMs }]
  })
  return splitLiveReply(messages, assistantId, {
    id: uid(), role: 'user', steered: true, createdAtMs: message.created_at_ms ?? Date.now(),
    blocks: [{ type: 'text', content: message.content }],
  })
}

/** Steer shows the message at once in the reply being streamed; the running
 *  turn takes it within moments (it cuts the answer or moves a running
 *  command to a background terminal). */
export function applySteerRequest(messages: ChatMessage[], id: string, content: string): ChatMessage[] {
  const live = messages.findLast(candidate => candidate.role === 'assistant' && candidate.streaming)
  if (!live) return messages
  return splitLiveReply(messages, live.id, {
    id, role: 'user', steered: true, steerPending: true, createdAtMs: Date.now(),
    blocks: [{ type: 'text', content }],
  }, true)
}

/** A steered message the turn did not take: it runs as a plain message instead. */
export function dropPendingSteer(messages: ChatMessage[], content?: string): ChatMessage[] {
  const index = messages.findIndex(candidate => candidate.steerPending && (content === undefined || messageText(candidate) === content))
  if (index < 0) return messages
  // The part of the reply kept above it goes too if nothing arrived there.
  const emptyAbove = index > 0 && messages[index - 1].role === 'assistant' && messages[index - 1].blocks.length === 0
  return [...messages.slice(0, emptyAbove ? index - 1 : index), ...messages.slice(index + 1)]
}

function messageText(message: ChatMessage): string {
  return message.blocks.map(block => block.type === 'text' ? block.content : '').join('')
}

/** Streamed content for the live reply. Until the turn confirms a steered
 *  message, what arrives still belongs to the answer being cut, above it. */
export function applyLiveContent(messages: ChatMessage[], assistantId: string, event: SSEEvent): ChatMessage[] {
  const index = messages.findIndex(candidate => candidate.id === assistantId)
  if (index < 0) return messages
  const target = index >= 2 && messages[index - 1].steerPending && messages[index - 2].role === 'assistant' ? index - 2 : index
  return messages.map((message, position) => position !== target ? message
    : { ...message, queued: false, blocks: applyContentEvent(message.blocks, event) })
}

function splitLiveReply(messages: ChatMessage[], assistantId: string, user: ChatMessage, keepAbove = false): ChatMessage[] {
  const index = messages.findIndex(candidate => candidate.id === assistantId)
  const now = Date.now()
  if (index < 0) return [...messages, user]
  const live = messages[index]
  const before: ChatMessage[] = live.blocks.length > 0 || keepAbove
    ? [{ ...live, id: uid(), streaming: false, pendingCommand: undefined, completedAtMs: now }]
    : []
  const continued: ChatMessage = { ...live, blocks: [], createdAtMs: now, completedAtMs: undefined }
  return [...messages.slice(0, index), ...before, user, continued, ...messages.slice(index + 1)]
}

export function applyUtilityEvent(messages: ChatMessage[], assistantId: string, event: SSEEvent): ChatMessage[] | null {
  if (event.type === 'command_result') return messages.map(message => message.id === assistantId
    ? { ...message, role: 'command', command: event.command,
        commandResult: { format: event.format, content: event.content, data: event.data, output: event.output }, blocks: [] }
    : message)
  if (event.type === 'compaction_start') {
    const index = messages.findIndex(message => message.id === assistantId)
    const divider: ChatMessage = { id: uid(), role: 'event', event: 'compaction',
      blocks: [{ type: 'compaction', content: 'Compacting context...' }], streaming: true }
    if (index < 0) return [...messages, divider]
    const live = messages[index]
    if (live.blocks.length === 0) return [...messages.slice(0, index), divider, ...messages.slice(index)]
    // Compaction between two steps of a reply: what came before stays above
    // the divider, and the reply goes on below it, as the transcript saves it.
    const now = Date.now()
    const before: ChatMessage = { ...live, id: uid(), streaming: false, pendingCommand: undefined, completedAtMs: now }
    const continued: ChatMessage = { ...live, blocks: [], createdAtMs: now, completedAtMs: undefined }
    return [...messages.slice(0, index), before, divider, continued, ...messages.slice(index + 1)]
  }
  if (event.type !== 'compaction' && event.type !== 'compaction_end') return null
  const index = messages.findLastIndex(message => message.event === 'compaction' && message.streaming)
  if (index < 0) return event.type === 'compaction'
    ? [...messages, { id: uid(), role: 'event', event: 'compaction',
        blocks: [{ type: 'compaction', content: event.content }] }]
    : messages
  if (event.type === 'compaction_end') return messages.filter((_, i) => i !== index)
  return messages.map((message, i) => i === index ? { ...message, streaming: false,
    blocks: [{ type: 'compaction', content: event.content }] } : message)
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export interface PendingInput {
  id: string
  prompt: string
  options: string[]
}

function hasInputDetails(run: RunInfo | null | undefined): boolean {
  return Boolean(run && run.status === 'needs_input' &&
    (run.input_prompt || run.input_options.length > 0))
}

export function isForegroundRun(run: RunInfo | null | undefined): boolean {
  return run?.source === 'http' || run?.source === 'subagent'
}

const CHAT_CACHE_LIMIT = 24

interface KeptChats {
  /** The rows each chat last showed. */
  chats: Map<string, { messages: ChatMessage[]; older: { chat: string | null; hasMore: boolean; before?: number } }>
  /** What the panel over the composer showed, so a running command is there at once on the way back. */
  panels: Map<string, { queue: QueueItem[]; terminals: TerminalItem[] }>
}

// Each runtime's opened chats, by runtime id. Switching runtime remounts the
// workspace; with this its chats show at once on the way back.
const keptChats = new Map<string, KeptChats>()
function keptChatsOf(cacheKey?: string): KeptChats {
  const kept = (cacheKey !== undefined && keptChats.get(cacheKey)) || { chats: new Map(), panels: new Map() }
  if (cacheKey !== undefined) keptChats.set(cacheKey, kept)
  return kept
}

/** A message on its way to the runtime, and those typed after it, which wait until it was taken. */
interface Sending { chat: string; taken: Promise<void>; sent: Promise<void>; later: QueueItem[] }
const LOCAL_QUEUE_ID = 'local-'

export function useChat(chatName: string | null, activeRun: RunInfo | null = null,
  onCommandResult?: (name: string, command: string) => void, cacheKey?: string) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const pendingEditRef = useRef<(() => void) | null>(null)
  const [loading, setLoading]   = useState(Boolean(chatName))
  const [streaming, setStreaming] = useState(false)
  const [pendingInput, setPendingInput] = useState<PendingInput | null>(null)
  // What waits for this chat (the user's messages and hooks), from the runtime,
  // and whether a turn the runtime started (a hook, a queued message) runs.
  // Kept per chat, so switching chats shows nothing stale.
  const [queueState, setQueueState] = useState<{ chat: string | null; items: QueueItem[] }>({ chat: null, items: [] })
  const [busyChat, setBusyChat] = useState<string | null>(null)
  const queue = queueState.chat === chatName ? queueState.items : NO_QUEUE
  // The chat's terminals that still run (background commands, REPLs).
  const [terminalState, setTerminalState] = useState<{ chat: string | null; items: TerminalItem[] }>({ chat: null, items: [] })
  const terminals = terminalState.chat === chatName ? terminalState.items : NO_TERMINALS
  const backgroundBusy = Boolean(chatName) && (busyChat === chatName || Boolean(activeRun && activeRun.chat === chatName))
  const abortRef        = useRef<(() => void) | null>(null)
  const sendingRef      = useRef<Sending | null>(null)
  const chatNameRef     = useRef<string | null>(chatName)
  const hookMsgRef      = useRef<string | null>(null)
  const hookEventRef    = useRef<string | null>(null)
  const streamingForRef = useRef<string | null>(null)
  // Stop was pressed for a turn this client did not send; its end marks it stopped.
  const stopRequestedRef = useRef(false)
  const [streamingOwner, setStreamingOwner] = useState<string | null>(null)
  // Long chats load in pages. `messages` starts with the latest one, at
  // history index `before`; older pages are kept apart (useChatWindow).
  const [older, setOlder] = useState<{ chat: string | null; hasMore: boolean; before?: number }>({ chat: chatName, hasMore: false })
  const showEndRef = useRef(() => {})
  const messagesRef = useRef(messages)
  useLayoutEffect(() => { messagesRef.current = messages })
  // A refresh fetches the latest page. It answers for older history only when
  // the chat has not grown past it (or a rewritten history drops what came before).
  const noteLatestPage = useCallback((chat: string, page: ChatPage) => {
    const firstIndex = page.firstIndex
    const olderRows = firstIndex === undefined ? [] : messagesRef.current.filter(message =>
      message.historyStartIndex !== undefined && message.historyStartIndex < firstIndex)
    const kept = page.hasMore && olderRows.length > 0 && olderRows.length < messagesRef.current.filter(message => !message.cachedLive).length &&
      continues(messagesRef.current, page)
    if (!kept) setOlder({ chat, hasMore: page.hasMore, before: firstIndex })
  }, [])
  const applyLatestPage = useCallback((chat: string, page: ChatPage, live: (messages: ChatMessage[]) => string | null | undefined) => {
    noteLatestPage(chat, page)
    setMessages(previous => reconcileChatWindow(previous, page, live(previous)))
  }, [noteLatestPage])
  const setStreamOwner = useCallback((name: string | null) => {
    streamingForRef.current = name
    setStreamingOwner(name)
  }, [])
  const activeAssistantIdRef = useRef<string | null>(null)
  const activeRunRef = useRef<RunInfo | null>(activeRun)
  const onCommandResultRef = useRef(onCommandResult)

  // Commit refs before passive effects so the guard
  // `chatNameRef.current !== name` in stream callbacks is always up to date,
  // including chunks delivered before passive effects run.
  useLayoutEffect(() => {
    chatNameRef.current = chatName
    activeRunRef.current = activeRun
    onCommandResultRef.current = onCommandResult
  }, [chatName, activeRun, onCommandResult])

  // Reconcile catalog snapshots before rendering. A live POST retains ownership
  // when a background hook temporarily becomes the latest catalog run.
  const runSnapshot = JSON.stringify([chatName, activeRun?.id, activeRun?.status, activeRun?.source,
    activeRun?.input_prompt, activeRun?.input_options])
  const [previousRunSnapshot, setPreviousRunSnapshot] = useState<string | null>(null)
  if (previousRunSnapshot !== runSnapshot) {
    setPreviousRunSnapshot(runSnapshot)
    setStreaming(Boolean(chatName) && (streamingOwner === chatName || isForegroundRun(activeRun)))
    setPendingInput(chatName && hasInputDetails(activeRun) && activeRun ? {
      id: activeRun.id, prompt: activeRun.input_prompt, options: activeRun.input_options,
    } : null)
  }

  // The run catalog reconnects by itself and is authoritative. When the
  // chat's run ends but this client missed the end event (a dropped stream),
  // the "working" state is stale: clear it and take the saved transcript,
  // which has the real tool calls and finish times.
  const lastRunRef = useRef<{ chat: string | null; id?: string }>({ chat: chatName, id: activeRun?.id })
  useEffect(() => {
    const previous = lastRunRef.current
    if (previous.id !== activeRun?.id) hm('run', 'from=' + previous.id, 'to=' + activeRun?.id, 'status=' + activeRun?.status)
    lastRunRef.current = { chat: chatName, id: activeRun?.id }
    if (!chatName || previous.chat !== chatName || !previous.id || activeRun || streamingForRef.current === chatName) return
    // Only a run that stays ended: between two runs (a queued message
    // starting) the catalog shows none for a moment. Acting on that ended the
    // new run's reply, and its text opened a second reply under an empty one.
    // A run showing again within the wait cancels this.
    let stale = false
    const timer = window.setTimeout(() => {
      if (stale) return
      hm('runEnded', 'prev=' + previous.id, 'msg=' + hookMsgRef.current, 'evt=' + hookEventRef.current)
      setBusyChat(current => current === chatName ? null : current)
      hm('clear1', String(hookMsgRef.current)); hookMsgRef.current = null
      hookEventRef.current = null
      // A reply still marked streaming means the end event was missed: take the
      // saved transcript. Otherwise the stream ended normally and its reply is
      // complete on screen; keep its rows, or rebuilding them from history
      // remounts the tool group and replays its entrance.
      const missedEnd = messagesRef.current.some(message => message.streaming)
      setMessages(messages => messages.some(message => message.streaming)
        ? messages.map(message => message.streaming ? { ...message, streaming: false, completedAtMs: message.completedAtMs ?? Date.now() } : message)
        : messages)
      fetchChatPage(chatName).then(page => {
        if (!stale && chatNameRef.current === chatName && !streamingForRef.current)
          applyLatestPage(chatName, page, messages => missedEnd ? undefined : messages.findLast(message => message.role === 'assistant')?.id)
      }).catch(() => {})
    }, RUN_END_SETTLE_MS)
    return () => { stale = true; window.clearTimeout(timer) }
  }, [chatName, activeRun, applyLatestPage])

  // Chats opened before show their last rows at once on the way back, and the
  // fresh page reconciles them in place, instead of a skeleton every switch.
  const [{ chats: chatCache, panels: panelCache }] = useState(() => keptChatsOf(cacheKey))
  // A replay rebuilds the running turn from its start. The turn as it was
  // last seen stays on screen until the replay has caught up with it.
  const [held, setHeld] = useState<{ chat: string; rows: ChatMessage[]; size: number } | null>(null)
  const holdKeptTurn = useCallback((chat: string) => {
    const start = keptTurnStart(messagesRef.current)
    if (start < 0) return
    const rows = messagesRef.current.slice(start)
    setHeld({ chat, rows, size: turnSize(rows) })
  }, [])
  // The replayed reply takes over the kept one's row instead of remounting it.
  const keptReplyId = useCallback(() => messagesRef.current.findLast(row => row.cachedLive && row.role === 'assistant')?.id, [])
  useEffect(() => {
    if (!held) return
    const timer = window.setTimeout(() => setHeld(null), HOLD_REPLAY_MS)
    return () => window.clearTimeout(timer)
  }, [held])
  const replaying = held !== null && held.chat === chatName && messages.some(message => message.streaming) &&
    turnSize(messages.slice(unsavedStart(messages))) < held.size
  if (held && !replaying && !messages.some(message => message.cachedLive)) setHeld(null)
  const shownMessages = useMemo(() => replaying && held
    ? [...messages.slice(0, unsavedStart(messages)), ...held.rows] : messages, [replaying, held, messages])
  // The rows on screen are from the last visit until the runtime answers.
  const [syncedChat, setSyncedChat] = useState<string | null>(null)
  // The same for its running commands, which are a request of their own: the
  // chat counts as connected once both have answered.
  const [syncedTerminals, setSyncedTerminals] = useState<string | null>(null)
  // A chat kept from before a runtime switch is taken from the cache on mount too.
  const [historyChat, setHistoryChat] = useState<string | null | undefined>(() => chatName && chatCache.has(chatName) ? undefined : chatName)
  if (historyChat !== chatName) {
    setHistoryChat(chatName)
    const cached = chatName ? chatCache.get(chatName) : undefined
    setOlder(cached?.older ?? { chat: chatName, hasMore: false })
    // Keep the rows only for this chat's own send that is still streaming. With no
    // chat open (New Session) there is no owner to match: a null owner would
    // keep the previous chat's rows, and they showed above the new chat's.
    setMessages(previous => chatName && streamingOwner === chatName && previous.some(message => message.streaming) ? previous : cached?.messages ?? [])
    setLoading(Boolean(chatName) && !cached)
    setSyncedChat(null)
    setSyncedTerminals(null)
    const panel = chatName ? panelCache.get(chatName) : undefined
    if (panel) {
      setQueueState({ chat: chatName, items: panel.queue })
      setTerminalState({ chat: chatName, items: panel.terminals })
    }
  }
  useEffect(() => {
    if (!chatName || (queueState.chat !== chatName && terminalState.chat !== chatName)) return
    panelCache.delete(chatName)
    panelCache.set(chatName, { queue, terminals })
    while (panelCache.size > CHAT_CACHE_LIMIT) panelCache.delete(panelCache.keys().next().value as string)
  }, [panelCache, chatName, queueState, terminalState, queue, terminals])
  useEffect(() => {
    if (!chatName || loading || historyChat !== chatName) return
    const cache = chatCache
    // The runtime replays a live reply when the chat reattaches; until then
    // the chat shows it as it was, marked so the real rows replace it.
    const saved = shownMessages.map(message => message.streaming ? { ...message, streaming: false, cachedLive: true } : message)
    cache.delete(chatName)
    if (!saved.length) return
    cache.set(chatName, { messages: saved, older: older.chat === chatName ? older : { chat: chatName, hasMore: false } })
    while (cache.size > CHAT_CACHE_LIMIT) cache.delete(cache.keys().next().value as string)
  }, [chatCache, chatName, historyChat, loading, shownMessages, older])

  const handleUserInput = useCallback((_name: string, event: Extract<SSEEvent, { type: 'user_input' }>) => {
    setPendingInput({ id: event.id, prompt: event.prompt, options: event.options })
  }, [])

  // Abort any in-flight stream when the user switches to a different chat.
  // Exception: new-chat creation calls send(text, name) and setActiveChat(name)
  // together, so streamingForRef === chatName by the time this effect runs.
  useEffect(() => {
    if (abortRef.current && streamingForRef.current !== chatName) {
      pendingEditRef.current?.()
      pendingEditRef.current = null
      abortRef.current()
      abortRef.current        = null
      setStreamOwner(null)
    }
  }, [chatName, setStreamOwner])

  // Leaving the workspace must close the reader just like switching chats.
  // This detaches the UI; it does not cancel the runtime's background work.
  useEffect(() => () => {
    pendingEditRef.current?.()
    pendingEditRef.current = null
    activeAssistantIdRef.current = null
    abortRef.current?.()
    abortRef.current = null
  }, [])

  // When the app comes back (iOS drops the connections of a suspended web
  // app without reporting it), do what switching away and back does: drop the
  // readers, reload the chat and reattach to a turn that is still running.
  // The runtime replays that turn from its start, so nothing is lost.
  // Messages the user steered leave the queue at once. The runtime's next
  // queue updates still list them (as next) until the turn takes them;
  // showing them again would slide the queue back in and out.
  const steeredRef = useRef(new Set<string>())
  const withoutSteered = useCallback((items: QueueItem[]) => {
    for (const id of steeredRef.current) if (!items.some(item => item.id === id)) steeredRef.current.delete(id)
    const later = sendingRef.current?.chat === chatNameRef.current ? sendingRef.current?.later ?? [] : []
    return [...items.filter(item => !steeredRef.current.has(item.id)), ...later]
  }, [])
  const [resumeCount, setResumeCount] = useState(0)
  useEffect(() => onAppResume(() => {
    pendingEditRef.current?.()
    pendingEditRef.current = null
    abortRef.current?.()
    abortRef.current = null
    activeAssistantIdRef.current = null
    setStreamOwner(null)
    // The event stream reattaches below and replays a turn still running,
    // which marks the chat busy again; a turn that ended while away does not.
    setBusyChat(null)
    hm('clear2', String(hookMsgRef.current)); hookMsgRef.current = null
    hookEventRef.current = null
    setMessages(previous => previous.map(message => message.streaming ? { ...message, streaming: false, cachedLive: true } : message))
    setSyncedChat(null)
    setSyncedTerminals(null)
    setResumeCount(count => count + 1)
  }), [setStreamOwner])

  // A page that could not be fetched is asked for again, sooner at first.
  // The app often comes back before the phone's network does.
  const [historyRetry, setHistoryRetry] = useState(0)
  const historyFailures = useRef(0)
  useEffect(() => {
    if (!chatName) return

    let cancelled = false
    let retry: number | undefined

    openChatPage(chatName)
      .then(page => {
        if (cancelled) return
        setSyncedChat(chatName)
        setLoading(false)
        historyFailures.current = 0
        if (!messagesRef.current.some(m => m.streaming) && !keepRunningTurn(messagesRef.current, page)) noteLatestPage(chatName, page)
        setMessages(prev => {
          // A background run's replay can arrive before this page (after
          // switching back to the chat): keep its live rows after the saved
          // history, not instead of it.
          const hookLive = [hookEventRef.current, hookMsgRef.current]
          if (hookLive.some(id => id && prev.some(m => m.id === id && m.streaming)) && !prev.some(m => m.streaming && !hookLive.includes(m.id))) {
            const saved = reconcileChatWindow(prev.filter(m => !hookLive.includes(m.id)), page)
            return dropSavedRunRows([...saved, ...prev.filter(m => hookLive.includes(m.id))], hookLive)
          }
          if (prev.some(m => m.streaming)) return prev
          const running = keepRunningTurn(prev, page)
          if (running) return running
          // On app resume the rows already on screen keep their ids: rebuilding
          // them would remount every row (text flashing, the changes summary
          // showing before its text) and read as a new message, jumping to the end.
          return prev.length ? reconcileChatWindow(prev, page) : chatMessagesFromHistory(page.messages)
        })

        // send() already owns the stream for this chat (new-chat creation calls
        // setActiveChat + send together, so streamingForRef is set before this
        // .then fires). Opening a second reader would duplicate events.
        if (streamingForRef.current === chatName) return

        // Attempt to reconnect to a still-running turn for this chat.
        // The backend replays all events from the beginning so we can rebuild
        // the assistant message even if we switched away mid-stream.
        const assistantId = keptReplyId() ?? uid()
        let gotFirstEvent = false

        const abort = reconnectStream(
          chatName,
          (event) => {
            if (cancelled || chatNameRef.current !== chatName) return
            if (event.type === 'user_input') {
              if (hasInputDetails(activeRunRef.current))
                handleUserInput(chatName, event)
              return
            }
            if (!gotFirstEvent) {
              gotFirstEvent = true
              holdKeptTurn(chatName)
              setStreamOwner(chatName)
              setStreaming(true)
              setMessages(prev => dropSavedRunRows([...withoutKeptTurn(prev), {
                id: assistantId,
                role: 'assistant',
                blocks: [],
                streaming: true,
                replayUntilMs: performance.now() + REPLAY_WINDOW_MS,
                createdAtMs: activeRunRef.current?.started_at_ms ?? Date.now(),
              }], [assistantId], true))
              activeAssistantIdRef.current = assistantId
            }
            if (event.type === 'status' && event.status === 'stopped') {
              setMessages(prev => prev.map(m => m.id === assistantId
                ? { ...m, streaming: false, stopped: true, completedAtMs: Date.now() }
                : m))
              setStreaming(false)
              return
            }
            if (event.type === 'steered') {
              setMessages(prev => applySteeredEvent(prev, assistantId, event.message))
              return
            }
            if (event.type === 'command_result' || event.type === 'compaction_start' ||
                event.type === 'compaction' || event.type === 'compaction_end') {
              setMessages(prev => applyUtilityEvent(prev, assistantId, event) ?? prev)
              if (event.type === 'command_result') onCommandResultRef.current?.(chatName, event.command)
              return
            }
            setMessages(prev => applyLiveContent(prev, assistantId, event))
          },
          () => { // onDone
            if (cancelled || chatNameRef.current !== chatName) return
            setMessages(prev => prev.flatMap(m => m.id === assistantId && m.blocks.length === 0 && m.role === 'assistant'
              ? [] : [{ ...m, streaming: m.id === assistantId ? false : m.streaming,
                completedAtMs: m.id === assistantId ? Date.now() : m.completedAtMs }]))
            setStreaming(false)
            setStreamOwner(null)
            abortRef.current = null
            void fetchChatPage(chatName).then(page => {
              if (chatNameRef.current === chatName && !streamingForRef.current) applyLatestPage(chatName, page, () => assistantId)
            }).catch(() => {})
          },
          () => { // onNotFound — no active turn
            if (cancelled || chatNameRef.current !== chatName) return
            // reconnectStream also uses this callback when its SSE request
            // drops. If it had already replayed an event, leaving these refs
            // intact permanently disables the composer: the active-run effect
            // deliberately refuses to clear a stream owned by this chat.
            if (gotFirstEvent) {
              setMessages(prev => prev.map(m => m.id === assistantId
                ? { ...m, streaming: false, completedAtMs: Date.now() }
                : m))
            }
            setStreamOwner(null)
            setPendingInput(null)
            setStreaming(isForegroundRun(activeRunRef.current))
            abortRef.current = null
            // The turn left running has ended since: take its saved reply.
            // A turn the runtime started replays on the event stream instead.
            if (!gotFirstEvent && !activeRunRef.current && messagesRef.current.some(m => m.cachedLive)) {
              void fetchChatPage(chatName).then(latest => {
                if (!cancelled && !messagesRef.current.some(m => m.streaming)) applyLatestPage(chatName, latest, () => undefined)
              }).catch(() => {})
            }
          },
        )

        if (cancelled) {
          abort()
        } else {
          abortRef.current = abort
        }
      })
      .catch((error: Error & { status?: number }) => {
        if (cancelled) return
        // The runtime says there is no such chat: it is empty. Anything else is
        // a connection problem: keep what is on screen (or its skeleton) and
        // ask again. Clearing it showed the new-chat screen until then.
        if (error.status === 404) {
          setSyncedChat(chatName)
          setLoading(false)
          setMessages(prev => prev.some(m => m.streaming) ? prev : [])
          return
        }
        // Its own reply may already be arriving (a new chat's first message).
        if (messagesRef.current.length) setLoading(false)
        retry = window.setTimeout(() => setHistoryRetry(count => count + 1), Math.min(8000, 500 * 2 ** historyFailures.current++))
      })

    return () => { cancelled = true; window.clearTimeout(retry) }
  }, [chatName, handleUserInput, setStreamOwner, resumeCount, applyLatestPage, noteLatestPage, historyRetry, holdKeptTurn, keptReplyId])

  const [eventsRetry, setEventsRetry] = useState(0)
  const eventsFailures = useRef(0)
  useEffect(() => {
    if (!chatName) return
    const subscribedAt = performance.now()
    let retry: number | undefined
    void fetchQueue(chatName).then(items => {
      if (chatNameRef.current === chatName) setQueueState({ chat: chatName, items: withoutSteered(items) })
    }).catch(() => {})
    let left = false
    let terminalsRetry: number | undefined
    const loadTerminals = (attempt: number) => {
      fetchTerminals(chatName).then(items => {
        if (left) return
        setTerminalState({ chat: chatName, items: items.filter(item => item.running) })
        setSyncedTerminals(chatName)
      }).catch((error: Error & { status?: number }) => {
        if (left) return
        // An answer, only not a list (a new chat, an older runtime): nothing to
        // wait for. A lost request is asked again.
        if (error.status !== undefined && error.status < 500) setSyncedTerminals(chatName)
        else terminalsRetry = window.setTimeout(() => loadTerminals(attempt + 1), Math.min(8000, 500 * 2 ** attempt))
      })
    }
    loadTerminals(0)
    hm('clear3', String(hookMsgRef.current)); hookMsgRef.current = null
    hookEventRef.current = null
    const abort = streamHookEvents(chatName, (event) => {
      eventsFailures.current = 0
      if (event.type !== 'text') hm('event', event.type, String(hookMsgRef.current))
      if (chatNameRef.current !== chatName) return
      if (event.type === 'queue') {
        setQueueState({ chat: chatName, items: withoutSteered(event.items) })
        return
      }
      if (event.type === 'terminals') {
        setTerminalState({ chat: chatName, items: event.items.filter(item => item.running) })
        setSyncedTerminals(chatName)
        return
      }
      if (event.type === 'queued_turn_start' || event.type === 'user_message') {
        if (event.type === 'user_message' && streamingForRef.current === chatName) return
        // One of the user's queued or cross-client (TUI) messages starts: their bubble, then the reply.
        const message = event.message as Message & { display_content?: string }
        const startedAtMs = message.created_at_ms ?? Date.now()
        // The reply row starts with it, as for a message sent directly, so
        // "Working for" and the thinking line show at once, not at the
        // reply's first output.
        const replyId = keptReplyId() ?? uid()
        holdKeptTurn(chatName)
        hm(event.type === 'user_message' ? 'userMsgStart' : 'queuedStart', replyId)
        hookMsgRef.current = replyId
        hookEventRef.current = null
        stopRequestedRef.current = false
        setBusyChat(chatName)
        setMessages(prev => [...dropPendingSteer(withoutKeptTurn(prev), message.display_content ?? message.content), {
          id: uid(), role: 'user', createdAtMs: startedAtMs,
          blocks: [{ type: 'text', content: message.display_content ?? message.content }],
        }, { id: replyId, role: 'assistant', blocks: [], streaming: true, createdAtMs: startedAtMs }])
        return
      }
      if (event.type === 'hook_start' || event.type === 'background_start') {
        if (event.type === 'hook_start') setBusyChat(chatName)
        if (event.type === 'background_start') return
        const id = hookEventRef.current ?? uid()
        holdKeptTurn(chatName)
        hookEventRef.current = id
        const content = event.content?.replace(/^\[Event:[^\]]*\]\s*/, '').trim()
        const hookMessage: ChatMessage = {
          id, role: 'event', hook: event.hook, trigger: event.trigger,
          queued: event.phase === 'queued', streaming: true,
          blocks: content ? [{ type: 'text', content }] : [],
        }
        setMessages(rows => {
          const prev = withoutKeptTurn(rows)
          if (prev.some(m => m.id === id)) return prev.map(m => m.id === id ? hookMessage : m)
          const responseIndex = prev.findIndex(m => m.id === hookMsgRef.current)
          const next = responseIndex < 0 ? [...prev, hookMessage]
            : [...prev.slice(0, responseIndex), hookMessage, ...prev.slice(responseIndex)]
          // A rejoined run replays from its start: drop its saved copy.
          return dropSavedRunRows(next, [id, hookMsgRef.current])
        })
        return
      }
      if (event.type === 'hook_running') {
        stopRequestedRef.current = false
        setBusyChat(chatName)
        const id = hookEventRef.current
        if (id) setMessages(prev => prev.map(m => m.id === id ? { ...m, queued: false } : m))
        return
      }
      if (event.type === 'live_run_start') {
        if (streamingForRef.current !== chatName) setBusyChat(chatName)
        return
      }
      if (event.type === 'hook_end' || event.type === 'background_end' || event.type === 'status' || event.type === 'live_run_end') {
        if (event.type === 'live_run_end' && streamingForRef.current === chatName) return
        if (event.type !== 'background_end') setBusyChat(null)
        const id = hookMsgRef.current
        const eventId = hookEventRef.current
        hm('clear4', String(hookMsgRef.current)); hookMsgRef.current = null
        hookEventRef.current = null
        // The user pressed Stop: the reply ends stopped, as a stopped send does.
        const stopped = stopRequestedRef.current
          || (event.type === 'status' && event.status === 'stopped')
          || (event.type === 'live_run_end' && event.status === 'cancelled')
        stopRequestedRef.current = false
        setMessages(prev => prev.flatMap(m => m.id !== id && m.id !== eventId ? [m]
          : event.type === 'hook_end' && event.discarded ? []
          : [{ ...m, queued: false, streaming: false, completedAtMs: Date.now(),
              ...(stopped && m.id === id ? {
                stopped: true,
                blocks: m.blocks.map(block => block.type === 'tool_call' && block.result === undefined
                  ? { ...block, result: { error: 'Stopped by user' } } : block),
              } : {}) }]))
        return
      }
      if (event.type === 'user_input') {
        handleUserInput(chatName, event)
        return
      }
      if (event.type === 'steered') {
        const id = hookMsgRef.current
        const message = (event as { message: Message }).message
        setMessages(prev => id ? applySteeredEvent(prev, id, message) : [...prev, {
          id: uid(), role: 'user', steered: true, createdAtMs: message.created_at_ms ?? Date.now(),
          blocks: [{ type: 'text', content: message.content }],
        }])
        return
      }
      if (!['text', 'thinking', 'tool_call', 'tool_result', 'compaction', 'notice'].includes(event.type)) return
      const opening = !hookMsgRef.current
      if (opening) {
        hm('opening', event.type)
        const id = keptReplyId() ?? uid()
        holdKeptTurn(chatName)
        hookMsgRef.current = id
        setBusyChat(chatName)
        // Right after opening the chat this is a replay of what already ran.
        const replayUntilMs = performance.now() - subscribedAt < REPLAY_WINDOW_MS ? subscribedAt + REPLAY_WINDOW_MS : undefined
        setMessages(prev => [...withoutKeptTurn(prev), { id, role: 'assistant', blocks: [], streaming: true, replayUntilMs, createdAtMs: activeRunRef.current?.started_at_ms ?? Date.now() }])
      }
      const id = hookMsgRef.current!
      const eventId = hookEventRef.current
      setMessages(prev => {
        const next = applyLiveContent(prev, id, event as SSEEvent)
        // The run's first row (a background notice) tells where its saved copy starts.
        return opening ? dropSavedRunRows(next, [eventId, id]) : next
      })
    }, () => {
      const id = hookMsgRef.current
      const eventId = hookEventRef.current
      hm('clear5', String(hookMsgRef.current)); hookMsgRef.current = null
      hookEventRef.current = null
      setMessages(prev => prev.map(m => m.id === id || m.id === eventId ? { ...m, queued: false, streaming: false, completedAtMs: Date.now() } : m))
      if (chatName) void fetchChatPage(chatName).then(page => {
        if (chatNameRef.current === chatName && !streamingForRef.current && !hookMsgRef.current) applyLatestPage(chatName, page, () => id)
      }).catch(() => {})
      // The stream does not reconnect by itself: without this, a chat whose
      // connection dropped showed nothing new until it was opened again.
      retry = window.setTimeout(() => setEventsRetry(count => count + 1), Math.min(15000, 1000 * 2 ** eventsFailures.current++))
    })
    return () => { left = true; window.clearTimeout(terminalsRetry); window.clearTimeout(retry); hookMsgRef.current = null; hookEventRef.current = null; abort() }
  }, [chatName, handleUserInput, setStreamOwner, resumeCount, eventsRetry, applyLatestPage, withoutSteered, holdKeptTurn, keptReplyId])

  const send = useCallback(async (text: string, targetName?: string, targetAgent?: string, securityMode?: SecurityMode, reasoningEffort?: ReasoningEffort, model?: string, replaceLastUser?: string, editIdentity?: { index: number; createdAtMs?: number; requestId?: string }) => {
    const name = targetName ?? chatName
    if (!name) return
    // While a turn runs, a new message waits in the chat's queue with hooks,
    // in arrival order, and shows above the composer until its turn.
    if ((streaming || backgroundBusy) && replaceLastUser === undefined) {
      const first = sendingRef.current
      if (first?.chat !== name) { await enqueueMessage(name, text); return }
      // The message before it is still on its way, as while WSL opens. This one
      // waits here, or it could arrive first.
      const local: QueueItem = { id: `${LOCAL_QUEUE_ID}${uid()}`, kind: 'message', label: text, content: text, steer: false }
      const runtime = runtimeTransport()
      first.later.push(local)
      setQueueState(prev => ({ chat: name, items: [...(prev.chat === name ? prev.items : []), local] }))
      await first.taken
      if (!first.later.includes(local)) return // taken back
      // One after the other, in the order they were typed.
      const sent = first.sent.catch(() => {}).then(async () => { await enqueueMessage(name, text, runtime) })
      first.sent = sent
      await sent.finally(() => setQueueState(prev => ({ ...prev, items: prev.items.filter(item => item.id !== local.id) })))
      return
    }
    if (replaceLastUser !== undefined) {
      activeAssistantIdRef.current = null
      abortRef.current?.()
      abortRef.current = null
    }

    // Sent from further up: the chat shows its end again.
    showEndRef.current()
    const startedAtMs = Date.now()
    const userMsg: ChatMessage = {
      id: uid(), role: 'user', blocks: [{ type: 'text', content: text }],
      commandInput: /^\/[^\s]+(?:\s|$)/.test(text) && !text.includes('\n'),
      createdAtMs: startedAtMs,
    }
    const assistantId = uid()
    const assistantMsg: ChatMessage = {
      id: assistantId, role: 'assistant', blocks: [], streaming: true,
      createdAtMs: startedAtMs,
      pendingCommand: userMsg.commandInput ? text.trim().split(/\s/, 1)[0] : undefined,
    }

    let editAccepted = false
    let editFailure: Error | undefined
    let resolveEdit = () => {}
    let rejectEdit: (error: Error) => void = () => {}
    const confirmation = replaceLastUser !== undefined ? new Promise<void>((resolve, reject) => {
      resolveEdit = resolve; rejectEdit = reject
    }) : undefined
    if (confirmation) pendingEditRef.current = () => {
      const error = Object.assign(new Error('Editing was interrupted before confirmation. Reload to check the saved message.'), { preserveAttachments: true })
      rejectEdit(error)
    }
    const publishMessages = (acceptedUser = userMsg) => setMessages(prev => {
      const lastUser = prev.map(message => message.role).lastIndexOf('user')
      return [...(replaceLastUser !== undefined ? prev.slice(0, lastUser) : prev), acceptedUser, assistantMsg]
    })
    if (replaceLastUser === undefined) publishMessages()
    else setMessages(prev => prev.map(message => message.streaming ? { ...message, streaming: false } : message))
    const refreshSaved = async () => {
      const page = await fetchChatPage(name)
      if (chatNameRef.current !== name || streamingForRef.current) return
      applyLatestPage(name, page, () => editAccepted || replaceLastUser === undefined ? assistantId : undefined)
    }
    setStreaming(true)
    setStreamOwner(name)
    activeAssistantIdRef.current = assistantId
    let settle = () => {}
    const sending: Sending = { chat: name, taken: new Promise(resolve => { settle = resolve }), sent: Promise.resolve(), later: [] }
    sendingRef.current = sending
    const isTaken = () => {
      if (sendingRef.current === sending) sendingRef.current = null
      settle()
    }

    const detach = streamMessage(
      name,
      text,
      (event: SSEEvent) => {
        isTaken()
        if (activeAssistantIdRef.current !== assistantId) return
        if (chatNameRef.current !== name) return  // switched away — drop stale event
        if (event.type === 'user_accepted') {
          const savedUser = { ...userMsg, historyStartIndex: event.message_index, historyEndIndex: event.message_index, createdAtMs: event.created_at_ms, requestId: event.request_id }
          if (replaceLastUser !== undefined) { editAccepted = true; publishMessages(savedUser); pendingEditRef.current = null; resolveEdit() }
          else setMessages(previous => previous.map(message => message.id === userMsg.id ? savedUser : message))
          return
        }
        if (event.type === 'error') {
          if (replaceLastUser !== undefined && !editAccepted) { editFailure = new Error(event.message); return }
          setMessages(previous => previous.map(message => message.id === assistantId
            ? { ...message, blocks: [...message.blocks, { type: 'text', content: `**Error:** ${event.message}` }] } : message))
          return
        }
        // user_input doesn't touch message state — handled separately.
        if (event.type === 'user_input') {
          handleUserInput(name, event)
          return
        }

        if (event.type === 'status' && event.status === 'stopped') {
          setMessages(prev => prev.map(m => m.id === assistantId
            ? { ...m, streaming: false, stopped: true, completedAtMs: Date.now() }
            : m))
          setPendingInput(null)
          setStreaming(false)
          setStreamOwner(null)
          abortRef.current = null
          return
        }

        if (event.type === 'steered') {
          setMessages(prev => applySteeredEvent(prev, assistantId, event.message))
          return
        }
        if (event.type === 'command_result' || event.type === 'compaction_start' ||
            event.type === 'compaction' || event.type === 'compaction_end') {
          setMessages(prev => applyUtilityEvent(prev, assistantId, event) ?? prev)
          if (event.type === 'command_result') onCommandResultRef.current?.(name, event.command)
          return
        }

        setMessages(prev => applyLiveContent(prev, assistantId, event))
      },
      () => {
        isTaken()
        if (chatNameRef.current !== name) return  // switched away — don't touch state
        if (activeAssistantIdRef.current !== assistantId) return
        setStreamOwner(null)
        setMessages(prev => prev.flatMap(m => m.id === assistantId && m.blocks.length === 0 && m.role === 'assistant'
          ? [] : [{ ...m, streaming: m.id === assistantId ? false : m.streaming,
            completedAtMs: m.id === assistantId ? Date.now() : m.completedAtMs }]))
        setPendingInput(null)
        setStreaming(false)
        abortRef.current = null
        pendingEditRef.current = null
        if (confirmation && !editAccepted) {
          const error = Object.assign(editFailure ?? new Error('The runtime did not confirm this edit.'), {
            preserveAttachments: !editFailure || (!editFailure.message.includes('Cannot edit') && !editFailure.message.includes('Chat history changed')),
          })
          void refreshSaved().catch(() => {}).finally(() => rejectEdit(error))
        } else void refreshSaved().catch(() => {})
      },
      (error: Error) => {
        isTaken()
        if (chatNameRef.current !== name) return  // switched away — don't touch state
        if (activeAssistantIdRef.current !== assistantId) return
        setStreamOwner(null)
        setMessages(prev => prev.map(m => {
          if (m.id !== assistantId) return m
          const hasText = m.blocks.some(b => b.type === 'text' && (b as TextBlock).content)
          return {
            ...m,
            streaming: false,
            completedAtMs: Date.now(),
            blocks: hasText ? m.blocks : [...m.blocks, { type: 'text', content: '[Error]' }],
          }
        }))
        setPendingInput(null)
        setStreaming(false)
        abortRef.current = null
        pendingEditRef.current = null
        if (confirmation && !editAccepted) void refreshSaved().catch(() => {}).finally(() => rejectEdit(Object.assign(error, { preserveAttachments: true })))
      },
      targetAgent,
      securityMode,
      reasoningEffort,
      model,
      replaceLastUser,
      editIdentity,
    )
    // Those that wait behind it still have to follow it when the user leaves.
    abortRef.current = () => { if (sending.later.length) void sending.taken.then(detach); else detach() }
    return confirmation
  }, [chatName, streaming, backgroundBusy, handleUserInput, setStreamOwner, applyLatestPage])

  // Sends a queued message into the running turn and shows it there at once.
  const steerQueued = useCallback(async (id: string) => {
    const name = chatNameRef.current
    if (!name) return
    if (id.startsWith(LOCAL_QUEUE_ID)) return // not at the runtime yet
    steeredRef.current.add(id)
    const item = queue.find(entry => entry.id === id && entry.kind === 'message')
    const pendingId = uid()
    if (item) {
      setMessages(prev => applySteerRequest(prev, pendingId, item.content))
      setQueueState(prev => prev.chat !== name ? prev : { chat: name, items: prev.items.filter(entry => entry.id !== id) })
    }
    try {
      await steerQueuedMessage(name, id)
    } catch (error) {
      steeredRef.current.delete(id)
      setMessages(prev => prev.filter(message => message.id !== pendingId))
      void fetchQueue(name).then(items => {
        if (chatNameRef.current === name) setQueueState({ chat: name, items })
      }).catch(() => {})
      throw error
    }
  }, [queue])

  // Takes back a queued message of the user's; returns its text for the composer.
  const takeBackQueued = useCallback(async (id: string) => {
    const name = chatNameRef.current
    const item = queue.find(entry => entry.id === id && entry.kind === 'message')
    if (!name || !item) return ''
    if (id.startsWith(LOCAL_QUEUE_ID)) {
      const later = sendingRef.current?.later
      const index = later?.findIndex(entry => entry.id === id) ?? -1
      if (!later || index < 0) return ''
      later.splice(index, 1)
      setQueueState(prev => ({ ...prev, items: prev.items.filter(entry => entry.id !== id) }))
      return item.content
    }
    await removeQueuedMessage(name, id)
    return item.content
  }, [queue])

  // Stops a running terminal; the runtime's terminals event then drops it.
  const stopChatTerminal = useCallback(async (terminal: string) => {
    const name = chatNameRef.current
    if (name) await stopTerminal(name, terminal)
  }, [])

  const abort = useCallback(() => {
    const name = chatNameRef.current
    if (!name) return
    // A turn this client did not send (a queued message, a hook, a notice)
    // streams on the chat's events: stop it on the runtime, and its end event
    // marks the reply stopped. A runtime whose chat cancel stops only sends
    // (404) stops it by its run id.
    if (!streamingForRef.current) {
      if (!backgroundBusy) return
      stopRequestedRef.current = true
      const run = activeRunRef.current
      void cancelChat(name).catch(() => run && run.chat === name ? cancelRun(run.id) : undefined).catch(() => {})
      return
    }
    pendingEditRef.current?.()
    pendingEditRef.current = null
    // One still on its way is stopped once it is there.
    const detach = abortRef.current
    const onItsWay = sendingRef.current?.chat === name ? sendingRef.current : null
    if (onItsWay) void onItsWay.taken.then(() => { detach?.(); return cancelChat(name) }).catch(() => {})
    else {
      void cancelChat(name).catch(() => {})
      detach?.()
    }
    abortRef.current = null
    setStreamOwner(null)
    setPendingInput(null)
    setStreaming(false)
    const assistantId = activeAssistantIdRef.current
    if (assistantId) {
      setMessages(prev => prev.map(m => m.id === assistantId
        ? {
            ...m,
            streaming: false,
            stopped: true,
            completedAtMs: Date.now(),
            blocks: m.blocks.map(block =>
              block.type === 'tool_call' && block.result === undefined
                ? { ...block, result: { error: 'Stopped by user' } }
                : block,
            ),
          }
        : m))
    }
  }, [setStreamOwner, backgroundBusy])

  // respond(choice) — 0-based option index, -1 to cancel.
  const respond = useCallback(async (choice: number) => {
    const name = chatNameRef.current
    const pending = pendingInput
    if (!name || !pending) return
    setPendingInput(null)
    await respondInput(name, pending.id, choice)
  }, [pendingInput])

  const dropTailAbove = useCallback((first: string) => {
    if (!chatName || held) return
    const cut = tailCut(messagesRef.current, first)
    if (cut === 0) return
    const dropped = messagesRef.current.slice(0, cut)
    const from = messagesRef.current[cut]
    noteOutline(chatName, dropped)
    setMessages(previous => previous.slice(Math.max(0, previous.findIndex(message => message.id === from.id))))
    setOlder({ chat: chatName, hasMore: true, before: from.historyStartIndex })
  }, [chatName, held])
  const { rows, older: olderMessages } = useChatWindow({
    chatName, tail: shownMessages, dropTailAbove,
    tailFrom: older.chat === chatName && older.hasMore ? older.before : undefined,
  })
  useLayoutEffect(() => { showEndRef.current = olderMessages.toEnd }, [olderMessages.toEnd])
  return { messages: shownMessages, rows, older: olderMessages, synced: !chatName || (syncedChat === chatName && syncedTerminals === chatName) || streaming, loading, streaming, busy: streaming || backgroundBusy, queue, terminals, terminalsKnown: terminalState.chat === chatName, pendingInput, send, abort, respond, steerQueued, takeBackQueued, stopTerminal: stopChatTerminal }
}
