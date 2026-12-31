import { CommandList, CommandOutput } from './CommandOutput'
import { hiddenAppCommands } from '#nubols/lib/commandPalette'
import { FileLinkContext, WorkspacePathContext } from '#nubols/lib/fileLinks'
import { MentionedImages, WorkspaceImage } from '#nubols/components/chat/WorkspaceImages'
import { isImagePath, looksLikePath } from '#nubols/lib/workspaceFiles'
import { ConfigurationSnapshot, ContextSnapshot, UsageSnapshot } from './RuntimeCommandSnapshot'
import { noticeHeadline } from '../../lib/noticeHeadline'
import { RunningText } from '#nubols/components/ui/running-text'
import { keepFileLinks } from '#nubols/lib/fileLinks'
import { cn } from '#nubols/lib/utils'
import { type ChatMessage, type ContentBlock } from '#nubols/hooks/useChat'
import { LiveToolGroup, ToolCallCard } from '#nubols/components/chat/ToolCallCard'
import { groupToolBlocks } from '#nubols/lib/toolGroups'
import { hookIcon } from '#nubols/lib/hookPresentation'
import { TurnChangeSummary } from '#nubols/components/chat/TurnChangeSummary'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '#nubols/components/ui/tooltip'
import type { WorkspaceChange } from '#nubols/lib/api'
import { Loader2, Copy, Check, ChevronDown, ChevronRight, ThumbsUp, ThumbsDown, Minimize2, type LucideIcon } from 'lucide-react'
import { Children, createElement, isValidElement, memo, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { TOOL_ENTRANCE } from '#nubols/lib/toolMotion'
import { steadyMarkdown } from '#nubols/lib/steadyMarkdown'
import { CHUNK_SPREAD_MS, continueFadeTimeline, createFadeTimeline, rehypeWordFade, startWordFade, WORD_FADE_MS, type FadeTimeline } from '#nubols/lib/streamReveal'
import ReactMarkdown from 'react-markdown'
import { Button } from '#nubols/components/ui/button'
import { ProviderConfigurationContext } from '#nubols/lib/providerConfigurationContext'
import { settledMarkdown } from '#nubols/lib/settledMarkdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import { normalizeMathDelimiters } from '../../lib/mathDelimiters'
import { splitMarkdown } from '../../lib/markdownChunks'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { CodeBlock as SharedCodeBlock, CopyButton } from '#nubols/components/ui/code-block'
import { tableMarkdown } from '#nubols/lib/tableMarkdown'
import { UserMessageContent, UserMessageEditor } from './UserMessageContent'
import { Split, Pencil, PlugZap } from 'lucide-react'
import { openExternalLink } from '#nubols/lib/externalLink'

interface MessageBubbleProps {
  chatName?: string
  cwd?: string
  canEdit?: boolean
  onFork?: (message: ChatMessage) => Promise<void>
  onEdit?: (message: ChatMessage, content: string) => Promise<void>
  message: ChatMessage
  isLatestAssistant?: boolean
  /** The actions and time: only on the turn's last reply. */
  showActions?: boolean
  /** Shows the actions and time while another reply in the turn is hovered. */
  revealActions?: boolean
  /** What the copy action takes: the whole turn's text on its last reply. */
  copyText?: string
  turnChanges?: WorkspaceChange[]
  onOpenReviewChange?: (changeId: string) => void
}

export const MessageBubble = memo(function MessageBubble({ message, chatName, cwd = '.', canEdit = false, onFork, onEdit, isLatestAssistant = false, showActions = true, revealActions = false, copyText, turnChanges, onOpenReviewChange }: MessageBubbleProps) {
  const reduceMotion = useReducedMotion()
  const [editing, setEditing] = useState(false)
  if (message.event === 'compaction') return <CompactionDivider loading={message.streaming} />
  if (message.event === 'terminal' || message.event === 'subagent') {
    const notice = message.blocks.find(block => block.type === 'notice')
    return notice ? <NoticeRow notice={notice} event={message.event} /> : null
  }
  if (message.role === 'command') return <CommandBubble message={message} />
  if (message.role === 'event') return <EventBubble message={message} />
  const isUser = message.role === 'user'
  // A text block that has not received any text yet takes no row (and no gap).
  // Models that think without streaming it (GPT) send nothing between a
  // finished call and the next: show "Thinking" there, as other models do.
  const lastBlock = message.blocks.at(-1)
  const blocks = message.streaming && lastBlock?.type === 'tool_call' && lastBlock.result !== undefined
    && !message.blocks.some(block => block.type === 'tool_call' && block.result === undefined)
    ? [...message.blocks, { type: 'thinking' as const, content: '' }]
    : message.blocks
  const renderItems = isUser ? [] : groupToolBlocks(blocks, isLatestAssistant || Boolean(message.streaming), Boolean(message.streaming))
    .filter(item => item.type === 'group' || (item.block.type !== 'text' && item.block.type !== 'thinking') ||
      item.block.content.trim() ||
      // A thinking block without text (models that think silently) is only a
      // live "Thinking" indicator: shown while it is the reply's last block.
      (item.block.type === 'thinking' && message.streaming && item.index === blocks.length - 1))
  const actions = showActions || isUser
  const copyContent = message.blocks
    .filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text')
    .map(block => block.content)
    .join('\n\n')

  return (
    <div data-message-row className={cn('flex w-full min-w-0 max-w-full gap-3', isUser ? 'justify-end' : 'justify-start')}>
      <div className={cn(
        'group/message relative flex flex-col gap-2',
        actions && copyContent && !message.streaming && 'pb-7 -mb-7',
        isUser ? (editing ? 'items-end w-[min(42rem,82%)]' : 'items-end max-w-[82%]') : 'items-start flex-1 min-w-0',
      )}>
        {isUser ? (
          editing && onEdit ? <UserMessageEditor chat={chatName} content={copyContent} cwd={cwd} allowed={canEdit} onCancel={() => setEditing(false)} onSubmit={content => onEdit(message, content)} />
            : <UserMessageContent chat={chatName} content={copyContent} steered={message.steered} />
        ) : (
          // Assistant: render blocks in order
          // popLayout: a row that leaves (the thinking indicator, a finished
          // current call) fades out without holding its space, so what
          // replaces it takes its line at once.
          <div className="relative flex w-full min-w-0 max-w-full flex-col gap-2 text-sm leading-7 text-white/80">
            <AnimatePresence initial={!reduceMotion} mode="popLayout">
              {renderItems.map((item, i, items) => {
                // A notice (a terminal or subagent finished) is a row like a tool call.
                const tool = item.type === 'group' || item.block.type === 'tool_call' || item.block.type === 'notice'
                const previous = items[i - 1]
                const afterTool = previous && (previous.type === 'group' || previous.block.type === 'tool_call' || previous.block.type === 'notice')
                // A silent "Thinking" line that a call replaces keeps its row:
                // the call takes the thinking line's key and crossfades in place.
                const before = blocks[item.index - 1]
                const replacesThinking = tool && before?.type === 'thinking' && !before.content.trim()
                const content = item.type === 'group'
                  ? <LiveToolGroup kind={item.kind} blocks={item.blocks} entries={item.entries} live={item.live} renderNote={renderGroupNote}
                      activity={item.thinking && <Block block={item.thinking} streaming />} />
                  : <Block block={item.block} streaming={message.streaming && item.index === blocks.length - 1} replayUntil={message.replayUntilMs} />
                const silentThinking = item.type === 'block' && item.block.type === 'thinking' && !item.block.content.trim()
                return (
                  <motion.div
                    key={replacesThinking ? item.index - 1 : item.index}
                    data-tool-entry={tool ? '' : undefined}
                    // Streamed text fades in word by word; its container does not fade as well.
                    initial={reduceMotion || !tool ? false : { opacity: 0, filter: `blur(${TOOL_ENTRANCE.blur}px)` }}
                    animate={{ opacity: 1, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, transition: { duration: 0.1, ease: 'easeOut' } }}
                    transition={{ duration: reduceMotion ? 0 : TOOL_ENTRANCE.duration, ease: 'easeOut' }}
                    // Text after a tool row sits on the line a next row would use and
                    // is at least a row tall, so replacing that row never shifts the chat.
                    className={cn('min-w-0 max-w-full', afterTool && (tool ? '-mt-2' : '-mt-1 min-h-[34px]'),
                      // A reply's first "Thinking" line is a text line tall: the first
                      // words replace it without the reply (and the chat) shrinking.
                      silentThinking && !afterTool && '[&_[data-thinking-line]]:py-0')}
                  >
                    {silentThinking || replacesThinking
                      ? <div className="grid min-w-0 max-w-full">
                          <AnimatePresence initial={false} mode="wait">
                            <motion.div key={item.index} className="min-w-0 max-w-full [grid-area:1/1]"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1, transition: { duration: 0.18, ease: 'easeOut' } }}
                              exit={{ opacity: 0, transition: { duration: 0.1, ease: 'easeIn' } }}>
                              {content}
                            </motion.div>
                          </AnimatePresence>
                        </div>
                      : content}
                  </motion.div>
                )
              })}
              {message.streaming && renderItems.length === 0 && (
                <motion.div
                  key="thinking"
                  initial={reduceMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.18, ease: 'easeOut' } }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                  className="min-w-0 max-w-full"
                >
                  <ThinkingIndicator label={message.pendingCommand ? `Running ${message.pendingCommand}` : undefined} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
        {!isUser && turnChanges && (
          <TurnChangeSummary changes={turnChanges} onOpenChange={onOpenReviewChange} />
        )}
        {actions && !editing && copyContent && !message.streaming && (
          <MessageActions
            content={copyText || copyContent}
            isUser={isUser}
            alwaysVisible={!isUser && isLatestAssistant}
            revealed={revealActions}
            createdAtMs={message.createdAtMs}
            onFork={!isUser && onFork && !message.streaming && message.historyEndIndex !== undefined ? () => onFork(message) : undefined}
            showFork={!isUser && !message.streaming}
            onEdit={isUser && canEdit && onEdit ? () => setEditing(true) : undefined}
          />
        )}
      </div>

    </div>
  )
}, (previous, next) => previous.message === next.message
  && previous.chatName === next.chatName && previous.cwd === next.cwd && previous.canEdit === next.canEdit
  && previous.onFork === next.onFork && previous.onEdit === next.onEdit
  && previous.isLatestAssistant === next.isLatestAssistant && previous.showActions === next.showActions
  && previous.revealActions === next.revealActions && previous.copyText === next.copyText
  && previous.onOpenReviewChange === next.onOpenReviewChange
  && sameTurnChanges(previous.turnChanges, next.turnChanges))

function sameTurnChanges(previous?: WorkspaceChange[], next?: WorkspaceChange[]): boolean {
  if (previous === next) return true
  if (!previous || !next || previous.length !== next.length) return false
  return previous.every((change, index) => change === next[index])
}

const messageActionLayout = 'flex h-[23px] w-[23px] items-center justify-center rounded-lg leading-none transition-colors duration-150 focus-visible:outline-none'
const messageActionColors = 'text-white/35 hover:bg-white/[0.06] hover:text-white/70 focus-visible:bg-white/[0.06] focus-visible:text-white/70'

function MessageActions({
  content,
  isUser,
  alwaysVisible,
  revealed,
  createdAtMs,
  onFork,
  showFork,
  onEdit,
}: {
  content: string
  isUser: boolean
  alwaysVisible: boolean
  revealed: boolean
  createdAtMs?: number
  onFork?: () => Promise<void>
  showFork: boolean
  onEdit?: () => void
}) {
  const [feedback, setFeedback] = useState<'good' | 'bad' | null>(null)
  const [forking, setForking] = useState(false)
  const [error, setError] = useState('')

  const toggleFeedback = (next: 'good' | 'bad') => {
    setFeedback(current => current === next ? null : next)
  }

  return (
    <TooltipProvider delayDuration={250} disableHoverableContent>
      <div
        className={cn(
          'absolute bottom-0 flex items-center gap-0.5',
          isUser ? 'right-0' : '-left-[5px]',
        )}
      >
        {isUser && <MessageTimestamp createdAtMs={createdAtMs} />}
        <div
          className={cn(
            'flex items-center gap-0.5 transition-opacity duration-150 ease-out',
            alwaysVisible
              ? 'message-actions-latest opacity-100'
              : revealed ? 'opacity-100' : 'opacity-0 group-hover/message:opacity-100',
          )}
        >
          {content && <MessageCopyButton content={content} />}
          {onEdit && <Tooltip><TooltipTrigger asChild><button type="button" aria-label="Edit message" onClick={onEdit} className={cn(messageActionLayout, messageActionColors)}><Pencil size={13} /></button></TooltipTrigger><TooltipContent>Edit message</TooltipContent></Tooltip>}
          {!isUser && (
            <>
              {/* TODO: Wire assistant feedback to the backend once feedback persistence is available. */}
              <FeedbackButton
                label="Good response"
                selected={feedback === 'good'}
                selectedColor="green"
                onClick={() => toggleFeedback('good')}
              >
                <ThumbsUp size={13} className="block shrink-0" />
              </FeedbackButton>
              <FeedbackButton
                label="Bad response"
                selected={feedback === 'bad'}
                selectedColor="red"
                onClick={() => toggleFeedback('bad')}
              >
                <ThumbsDown size={13} className="block shrink-0" />
              </FeedbackButton>
            </>
          )}
          {showFork && <Tooltip><TooltipTrigger asChild><button type="button" aria-label="Fork chat from this message" disabled={!onFork || forking} className={cn(messageActionLayout, messageActionColors, 'disabled:opacity-40')} onClick={() => {
            if (!onFork) return
            setForking(true); setError('')
            void onFork().catch(reason => setError(reason instanceof Error ? reason.message : String(reason))).finally(() => setForking(false))
          }}>{forking ? <Loader2 size={13} className="animate-spin" /> : <Split size={13} className="rotate-90" />}</button></TooltipTrigger><TooltipContent>Fork chat from this message</TooltipContent></Tooltip>}
        </div>
        {!isUser && <MessageTimestamp createdAtMs={createdAtMs} revealed={revealed} />}
        {error && <span role="alert" className="ml-2 text-xs text-[var(--color-status-danger)]">{error}</span>}
      </div>
    </TooltipProvider>
  )
}

function formatMessageTime(createdAtMs: number): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(new Date(createdAtMs))
    .replace(/\sAM$/, ' a.m.')
    .replace(/\sPM$/, ' p.m.')
}

function MessageTimestamp({ createdAtMs, revealed = false }: { createdAtMs?: number; revealed?: boolean }) {
  if (!createdAtMs) return null
  const label = formatMessageTime(createdAtMs)
  return (
    <time
      dateTime={new Date(createdAtMs).toISOString()}
      className={cn('mobile-secondary ml-1 mr-1 whitespace-nowrap text-ui-md leading-none text-white/30 transition-opacity duration-150 ease-out', revealed ? 'opacity-100' : 'opacity-0 group-hover/message:opacity-100')}
    >
      {label}
    </time>
  )
}

function MessageCopyButton({ content }: { content: string }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    await navigator.clipboard.writeText(content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={copied ? 'Copied' : 'Copy message'}
          className={cn(messageActionLayout, messageActionColors)}
        >
          {copied
            ? <Check size={13} className="block shrink-0 text-[var(--color-status-success)]" />
            : <Copy size={13} className="block shrink-0" />
          }
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{copied ? 'Copied' : 'Copy message'}</TooltipContent>
    </Tooltip>
  )
}

function FeedbackButton({
  label,
  selected,
  selectedColor,
  onClick,
  children,
}: {
  label: string
  selected: boolean
  selectedColor: 'green' | 'red'
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={selected}
          onClick={onClick}
          className={cn(
            messageActionLayout,
            selected
              ? selectedColor === 'green'
                ? 'text-[var(--color-status-success)] hover:bg-[var(--color-status-success-surface)] focus-visible:bg-[var(--color-status-success-surface)]'
                : 'text-[var(--color-status-danger)] hover:bg-[var(--color-status-danger-surface-muted)] focus-visible:bg-[var(--color-status-danger-surface-muted)]'
              : messageActionColors,
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  )
}

// ── Hooks ────────────────────────────────────────────────────────────────────

/**
 * A hook, shown like a tool row: an icon for what started it, its title, and
 * a chevron. Opening it shows what it told the agent, in full.
 */
function HookRow({ icon, title, failed = false, status, children }: {
  icon: LucideIcon
  title: string
  failed?: boolean
  status?: ReactNode
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const expandable = Boolean(children)
  return (
    // The same size as a tool row (ToolCallCard), on phones too.
    <div data-hook-row className="w-full min-w-0 max-w-full text-ui-lg leading-7">
      <button
        type="button"
        onClick={() => expandable && setOpen(current => !current)}
        aria-expanded={expandable ? open : undefined}
        className={cn(
          'group/hook icon-row inline-flex min-w-0 max-w-full gap-2 rounded-lg py-1 text-left outline-none focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-1',
          !expandable && 'cursor-default',
        )}
      >
        {createElement(icon, {
          size: 13,
          'aria-hidden': true,
          className: cn('shrink-0', failed ? 'text-[var(--color-status-danger)]' : 'text-[var(--color-text-subtle)]'),
        })}
        <span className={cn(
          'min-w-0 truncate text-sm max-sm:text-base transition-colors',
          failed ? 'text-[var(--color-status-danger)]' : 'text-[var(--color-text-muted)] group-hover/hook:text-[var(--color-text-primary)]',
        )}>
          {title}
        </span>
        {status}
        {expandable && (open
          ? <ChevronDown size={13} className="shrink-0 text-[var(--color-text-subtle)]" />
          : <ChevronRight size={13} className="shrink-0 text-[var(--color-text-subtle)] opacity-0 group-hover/hook:opacity-100 group-focus-visible/hook:opacity-100" />)}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="hook-content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ height: { duration: 0.24, ease: [0.22, 1, 0.36, 1] }, opacity: { duration: 0.16 } }}
            className="min-w-0 max-w-full overflow-hidden"
          >
            <div data-hook-input className="ml-[6px] mt-1 flex min-w-0 max-w-full flex-col gap-2 border-l border-[var(--color-border-subtle)] pl-4 text-sm leading-7 text-[var(--color-text-muted)]">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function EventBubble({ message }: { message: ChatMessage }) {
  // A notice already renders its own heading. Do not wrap it in a second Hook.
  if (message.blocks.length === 1 && message.blocks[0].type === 'notice')
    return <NoticeRow notice={message.blocks[0]} />

  const title = message.hook || 'Hook'
  // No spinner while its run goes: the reply below shows that, as it does
  // after a notice row.
  const status = message.queued
    ? <span className="text-xs text-[var(--color-text-subtle)]">Queued</span>
    : null
  const body = message.blocks.length > 0 || message.stopped
    ? <>
        {message.trigger && <span className="text-xs text-[var(--color-text-subtle)]">{message.trigger}</span>}
        {message.blocks.map((block, i) => <div key={i} className="min-w-0 max-w-full"><Block block={block} /></div>)}
        {message.stopped && <span className="text-xs italic text-[var(--color-text-subtle)]">Stopped — partial response saved</span>}
      </>
    : null
  return (
    <HookRow icon={hookIcon({ source: message.trigger, hook: message.hook })} title={title} status={status}>
      {body}
    </HookRow>
  )
}

// ── Block dispatcher ──────────────────────────────────────────────────────────

function Block({ block, streaming = false, replayUntil }: { block: ContentBlock; streaming?: boolean; replayUntil?: number }) {
  switch (block.type) {
    case 'text':     return <TextBlock content={block.content.trim()} streaming={streaming} replayUntil={replayUntil} />
    case 'thinking': return <ThinkingBlock content={block.content.trim()} streaming={streaming} />
    case 'tool_call': return <ToolCallCard toolCall={block} />
    case 'compaction': return <CompactionDivider />
    case 'notice': return <NoticeRow notice={block} />
    case 'provider_setup': return <ProviderSetup />
  }
}

/** The runtime names what is wrong; where to fix it is this app's Settings. */
function ProviderSetup() {
  const configure = useContext(ProviderConfigurationContext)
  return configure && <Button variant="primary" size="small" onClick={configure}><PlugZap size={14} />Open provider settings</Button>
}

/**
 * A background terminal or a subagent finished. It is a hook like any other:
 * the hook header with its headline, then in gray what Nubols told the agent.
 * The agent's reply follows as a normal message.
 */
function NoticeRow({ notice, event }: { notice: Extract<ContentBlock, { type: 'notice' }>; event?: string }) {
  const newline = notice.content.indexOf('\n')
  const headline = noticeHeadline(newline < 0 ? notice.content : notice.content.slice(0, newline))
  const input = newline < 0 ? '' : notice.content.slice(newline).trim()
  return (
    <div role="status" className="w-full min-w-0">
      <HookRow icon={hookIcon({ event: event ?? notice.event })} title={headline} failed={!notice.ok}>
        {input && <div data-notice-input className="whitespace-pre-wrap break-words">{input}</div>}
      </HookRow>
    </div>
  )
}

function CompactionDivider({ loading = false }: { loading?: boolean }) {
  return (
    <div className="flex w-full items-center gap-3 py-2" role="separator" aria-label={loading ? 'Compacting context' : 'Context compacted'}>
      <div className="h-px flex-1 bg-white/[0.07]" />
      <div className="flex shrink-0 items-center gap-1.5 text-ui-lg leading-7 text-white/45">
        {!loading && <Minimize2 size={14} aria-hidden="true" />}
        {loading ? <RunningText text="Compacting context..." /> : <span>Context compacted</span>}
      </div>
      <div className="h-px flex-1 bg-white/[0.07]" />
    </div>
  )
}

const commandHeadings: Record<string, string> = {
  agent: 'Session agent',
  compact: 'Context compaction',
  cwd: 'Project directory',
  effort: 'Reasoning effort',
  safe: 'Safe list',
  security: 'Security mode',
  unsafe: 'Unsafe list',
}

function commandHeading(command: string | undefined) {
  if (!command) return 'Command result'
  return commandHeadings[command] ?? command.replace(/[-_]/g, ' ').replace(/^./, letter => letter.toUpperCase())
}

function CommandBubble({ message }: { message: ChatMessage }) {
  const result = message.commandResult
  const reduceMotion = useReducedMotion()
  // A result that just arrived takes the place of "Running /command".
  const [arrived] = useState(() => message.historyStartIndex === undefined)
  if (!result) return null
  const data = result.data
  // Fork has its own button under each reply, so the app leaves it out.
  const commands = (Array.isArray(data.commands) ? data.commands as { name: string; description: string }[] : [])
    .filter(command => !hiddenAppCommands.has(command.name))
  return (
    <motion.section initial={arrived && !reduceMotion ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ duration: 0.18, ease: 'easeOut' }}
      className="relative mt-1 mb-1 w-full overflow-hidden rounded-xl bg-[var(--color-surface-panel)] text-xs" aria-label={`/${message.command ?? 'command'} result`}>
      <header className="flex min-h-(--control-height-md) items-center justify-between gap-3 px-3 py-1">
        <span className="text-ui-xs leading-6 font-mono text-white/40 select-none">
          {result.format === 'context' ? 'Context' : result.format === 'help' ? 'Commands' : commandHeading(message.command)}
        </span>
      </header>
      {result.format === 'context' ? <ContextSnapshot data={data} />
      : result.format === 'usage' ? <UsageSnapshot data={data} />
      : result.format === 'config' ? <ConfigurationSnapshot data={data} />
      : result.format === 'help' ? <CommandList commands={commands} />
      : <CommandOutput command={message.command} output={result.output} data={data} content={result.content} />}
    </motion.section>
  )
}

// ── Text block ────────────────────────────────────────────────────────────────

/** A reply link: a workspace file opens in the Files panel, anything else in the browser. */
function MarkdownLink({ href, children }: { href?: string; children?: React.ReactNode }) {
  const openFile = useContext(FileLinkContext)
  const path = useContext(WorkspacePathContext)?.(href ?? '') ?? undefined
  return (
    <a
      data-file-path={path}
      data-file-mention={path && ''}
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={event => {
        if (href && openFile?.(href)) { event.preventDefault(); return }
        openExternalLink(event, message => console.error(message))
      }}
      className="text-white/75 underline underline-offset-2 hover:text-white/95 transition-colors"
    >
      {children}
    </a>
  )
}

/** `code` that names a file has the file's menu. */
function InlineCode({ children }: { children?: React.ReactNode }) {
  const resolve = useContext(WorkspacePathContext)
  const text = resolve ? Children.toArray(children).map(child => typeof child === 'string' ? child : '').join('') : ''
  const path = (looksLikePath(text) && resolve?.(text.replace(/\/$/, ''))) || undefined
  return (
    <code data-file-path={path} data-file-mention={path && ''}
      className="max-w-full break-all rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-ui-sm text-white/85">
      {children}
    </code>
  )
}

/** ![A picture](in/the/workspace.png) shows like one sent by the user; others load from their address. */
function MarkdownImage({ src, alt }: { src?: string; alt?: string }) {
  const path = useContext(WorkspacePathContext)?.(src ?? '')
  return path && isImagePath(path) ? <WorkspaceImage path={path} label={alt} /> : <img src={src} alt={alt} />
}

const copyTable = (button: HTMLElement) => tableMarkdown(
  Array.from(button.closest('[data-markdown-table]')?.querySelectorAll('tr') ?? [], row => Array.from(row.cells, cell => cell.textContent)))

// Table cells wrap at these widths and the table scrolls sideways beyond
// them. The cap sits on a block inside the cell: browsers disagree on
// max-width on table cells themselves.
const CELL_WIDTH = 'max-w-[min(60vw,32rem)] [:first-child>&]:max-w-[min(38vw,16rem)]'

const mdComponents: React.ComponentProps<typeof ReactMarkdown>['components'] = {
  p: ({ children, node }) => {
    const content = node?.children.filter(child => child.type !== 'text' || child.value.trim())
    const isTitle = content?.length === 1 && content[0].type === 'element' && content[0].tagName === 'strong'
    return <p className={cn('break-words [overflow-wrap:anywhere] last:mb-0', // Its top margin is a paragraph's: until its line ends, "**Total:** 3" looks like a title too.
      isTitle ? 'mt-3 mb-1.5 first:mt-0' : 'mb-3')}>{children}</p>
  },
  strong: ({ children }) => <strong className="font-semibold text-white/95">{children}</strong>,
  em:     ({ children }) => <em className="italic text-white/80">{children}</em>,
  h1:     ({ children }) => <h1 className="text-xl font-bold text-white/95 mt-5 mb-2">{children}</h1>,
  h2:     ({ children }) => <h2 className="text-lg font-semibold text-white/95 mt-4 mb-2">{children}</h2>,
  h3:     ({ children }) => <h3 className="text-base font-semibold text-white/90 mt-3 mb-1.5">{children}</h3>,
  ul:     ({ children }) => <ul className="list-disc list-outside pl-5 mb-3 space-y-1">{children}</ul>,
  ol:     ({ children }) => <ol className="list-decimal list-outside pl-5 mb-3 space-y-1">{children}</ol>,
  li:     ({ children }) => <li className="text-white/80">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-3 min-w-0 max-w-full border-l-2 border-white/20 pl-4 text-white/60 italic">{children}</blockquote>
  ),
  code: ({ children }) => <InlineCode>{children}</InlineCode>,
  img: ({ src, alt }) => <MarkdownImage src={typeof src === 'string' ? src : undefined} alt={alt} />,
  pre: ({ children }) => {
    const child = Children.toArray(children)[0]
    if (isValidElement<{ className?: string; children?: React.ReactNode }>(child)) {
      const match = /(?:^|\s)language-([^\s]+)/.exec(child.props.className ?? '')
      return (
        <CodeBlock
          language={match?.[1] ?? 'text'}
          code={String(child.props.children ?? '').replace(/\n$/, '')}
        />
      )
    }
    return <pre className="max-w-full overflow-x-auto">{children}</pre>
  },
  hr:  () => <hr className="border-white/[0.08] my-4" />,
  a: MarkdownLink,
  table: ({ children }) => (
    <div data-markdown-table className="group/table relative my-3 w-full min-w-0 max-w-full">
      <div className="w-full max-w-full overflow-x-auto overscroll-x-none rounded-xl border border-white/[0.08] bg-white/[0.015]">
        <table className="ui-type-desktop w-max min-w-full border-separate border-spacing-0 text-ui-md [&_tbody_tr:last-child_td]:border-b-0">{children}</table>
      </div>
      {/* Over the table's corner. The padding joins it to the table, so the pointer can reach it. */}
      <div className="pointer-events-none absolute bottom-full right-0 z-10 pb-1 opacity-0 transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 group-hover/table:pointer-events-auto group-hover/table:opacity-100">
        <CopyButton text={copyTable} label="Copy table" iconSize={13}
          className="ui-border-floating size-(--control-height-xs) bg-[var(--color-surface-overlay)] shadow-[var(--shadow-surface)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_10%,var(--color-surface-overlay))]" />
      </div>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-r border-white/[0.08] bg-white/[0.05] px-3 py-2 text-left font-semibold text-white/85 break-words [overflow-wrap:anywhere] last:border-r-0"><div className={CELL_WIDTH}>{children}</div></th>
  ),
  td: ({ children }) => (
    <td className="border-b border-r border-white/[0.08] px-3 py-2 text-white/70 break-words [overflow-wrap:anywhere] last:border-r-0"><div className={CELL_WIDTH}>{children}</div></td>
  ),
}

/**
 * Text that arrives while streaming shows as it comes, each new word fading
 * in (see streamReveal). Text that is already complete when it mounts, such
 * as history, shows at once.
 */
function TextBlock({ content, streaming, replayUntil = 0 }: { content: string; streaming: boolean; replayUntil?: number }) {
  const reduceMotion = useReducedMotion()
  // Text that streamed stays in pieces until it unmounts, so its end does not rebuild it.
  const [streamed] = useState(streaming)
  const markdown = normalizeMathDelimiters(streaming ? steadyMarkdown(content) : content)
  const containerRef = useRef<HTMLDivElement>(null)
  // Before paint: start the fade of each word span that is new (or was recreated).
  useLayoutEffect(() => {
    if (!streamed || !containerRef.current) return
    for (const word of containerRef.current.querySelectorAll<HTMLElement>('span.stream-word')) startWordFade(word)
  }, [streamed, markdown])
  return (
    <div ref={containerRef} className="min-w-0 max-w-full overflow-x-hidden text-ui-lg">
      {streamed ? <StreamedMarkdown markdown={markdown} fades={!reduceMotion} replayUntil={replayUntil} /> : <Markdown markdown={markdown} />}
      {/* While it is written, only whole lines: a name still growing is not a file yet. */}
      <MentionedImages markdown={streaming ? content.slice(0, content.lastIndexOf('\n') + 1) : content} />
    </div>
  )
}

// Single-dollar math stays off so prices read as text; see normalizeMathDelimiters.
const remarkPlugins = [remarkGfm, [remarkMath, { singleDollarTextMath: false }]] as React.ComponentProps<typeof ReactMarkdown>['remarkPlugins']

const settledRehypePlugins = [rehypeKatex]

// ReactMarkdown is a plain function without hooks, so its result can be kept.
const renderSettled = (markdown: string) => ReactMarkdown({
  children: markdown, remarkPlugins, rehypePlugins: settledRehypePlugins, components: mdComponents, urlTransform: keepFileLinks,
})

const Markdown = memo(function Markdown({ markdown, rehypePlugins }: { markdown: string; rehypePlugins?: React.ComponentProps<typeof ReactMarkdown>['rehypePlugins'] }) {
  if (!rehypePlugins) return settledMarkdown(markdown, renderSettled)
  return (
    <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={mdComponents} urlTransform={keepFileLinks}>
      {markdown}
    </ReactMarkdown>
  )
})

/** A growing reply. Only its last piece renders again as words arrive (see splitMarkdown). */
function StreamedMarkdown({ markdown, fades, replayUntil }: { markdown: string; fades: boolean; replayUntil: number }) {
  // The timeline of the newest piece, which the next one continues.
  const [nextTimeline] = useState(() => {
    let timeline = createFadeTimeline(replayUntil)
    return () => (timeline = continueFadeTimeline(timeline))
  })
  // Pieces are only ever added at the end, so their position identifies them.
  return splitMarkdown(markdown).map((piece, index) => fades
    ? <FadingMarkdown key={index} markdown={piece} nextTimeline={nextTimeline} />
    : <Markdown key={index} markdown={piece} />)
}

const FadingMarkdown = memo(function FadingMarkdown({ markdown, nextTimeline }: { markdown: string; nextTimeline: () => FadeTimeline }) {
  // When each word starts fading; filled in by the fade plugin as words arrive.
  // Replayed text (after a reload) is already written and shows at once.
  const [timeline] = useState(nextTimeline)
  // One more render once the last fade ends, so finished words are plain text.
  const [settled, settle] = useReducer((count: number) => count + 1, 0)
  useEffect(() => {
    const timer = window.setTimeout(settle, WORD_FADE_MS + CHUNK_SPREAD_MS + 50)
    return () => window.clearTimeout(timer)
  }, [markdown])
  // A new plugin per text or settle pass, so fades are recomputed each render that matters.
  // KaTeX runs after the fade plugin, which treats inline math like inline code.
  const rehypePlugins = useMemo(
    () => [rehypeWordFade({ timeline }), rehypeKatex],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [timeline, markdown, settled],
  )
  return <Markdown markdown={markdown} rehypePlugins={rehypePlugins} />
})

// ── Thinking block ────────────────────────────────────────────────────────────

/** Thinking kept inside a tool group, shown when the group is opened. */
const renderGroupNote = (block: ContentBlock) =>
  block.type === 'thinking' && block.content.trim() ? <ThinkingBlock content={block.content.trim()} streaming={false} /> : null

function ThinkingBlock({ content, streaming }: { content: string; streaming: boolean }) {
  const [open, setOpen] = useState(false)
  const { header, details } = splitThinkingContent(content)
  if (!details) {
    return <div data-thinking-line className={cn('py-0.5 text-sm leading-7 max-sm:text-base text-white/45')}>{streaming ? <RunningText text={header} /> : header}</div>
  }
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="group/thinking inline-flex max-w-full items-center gap-1.5 py-0.5 text-left text-sm leading-7 max-sm:text-base max-sm:text-base text-white/45 transition-colors hover:text-white/65 select-none"
      >
        <span className="min-w-0 truncate">{streaming ? <RunningText text={header} /> : header}</span>
        {open
          ? <ChevronDown aria-hidden="true" className="size-[13px] shrink-0 opacity-0 group-hover/thinking:opacity-100 group-focus-visible/thinking:opacity-100" />
          : <ChevronRight aria-hidden="true" className="size-[13px] shrink-0 opacity-0 group-hover/thinking:opacity-100 group-focus-visible/thinking:opacity-100" />}
      </button>
      <div
        className="grid transition-[grid-template-rows] duration-200 ease-in-out"
        style={{ gridTemplateRows: open && details ? '1fr' : '0fr' }}
      >
        <div className="overflow-hidden">
          <div className="max-h-[24rem] overflow-y-auto pr-2">
            <p className="mt-2 text-ui-lg text-white/40 whitespace-pre-wrap leading-7">
              {details}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

function splitThinkingContent(content: string): { header: string; details: string } {
  const normalized = content.trimStart()
  if (normalized.startsWith('**')) {
    const closing = normalized.indexOf('**', 2)
    if (closing < 0) {
      return { header: normalized.slice(2).trim() || 'Thinking', details: '' }
    }
    return {
      header: normalized.slice(2, closing).trim() || 'Thinking',
      details: normalized.slice(closing + 2).trim(),
    }
  }

  const [firstLine = '', ...rest] = normalized.split(/\r?\n/)
  return {
    header: firstLine.trim() || 'Thinking',
    details: rest.join('\n').trim(),
  }
}

// ── Tool call block ───────────────────────────────────────────────────────────


// Code block

// Chat uses the full Prism build so any language a model writes is highlighted.
// Memoized: while an answer streams, Markdown re-renders on every delta, and
// highlighting each finished code block again would cost most of the frame.
const CodeBlock = memo(function CodeBlock({ language, code }: { language: string; code: string }) {
  return <SharedCodeBlock code={code} language={language} highlighter={SyntaxHighlighter as never} />
})

// ── Utilities ─────────────────────────────────────────────────────────────────

/** Before the first word or tool call: the same sheen as a running tool row.
 *  A text line tall, so the first words replace it without the reply (and the
 *  chat scrolled to its bottom) shrinking; a tool row only grows it. */
function ThinkingIndicator({ label = 'Thinking' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="text-sm leading-7 max-sm:text-base">
      <RunningText text={label} />
    </div>
  )
}
