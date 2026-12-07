import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { MessageList } from '#nubols/components/chat/MessageList'
import { ToolPermissionContext } from '#nubols/lib/toolPermissionContext'
import { ChatInput } from '#nubols/components/chat/ChatInput'
import { ScrollToBottomButton } from '#nubols/components/chat/ScrollToBottomButton'
import { type ChatMessage, type PendingInput } from '#nubols/hooks/useChat'
import { type AgentInfo, type ModelInfo, type QueueItem, type TerminalItem, type ReasoningEffort, type ReasoningEffortChoice, type SecurityMode, type SessionInfo } from '#nubols/lib/api'
import { ShieldAlert, Check, X, ShieldCheck } from 'lucide-react'
import { cn } from '#nubols/lib/utils'

interface Props {
  onFork?: (message: ChatMessage) => Promise<void>
  onEdit?: (message: ChatMessage, content: string) => Promise<void>
  chatName: string | null
  messages: ChatMessage[]
  loading: boolean
  streaming: boolean
  pendingInput: PendingInput | null
  session: SessionInfo | null
  agents: AgentInfo[]
  pendingAgent: string | null
  onSend: (text: string, files?: File[]) => void | Promise<void>
  onAbort: () => void
  /** A turn is running (the user's or one the runtime started): new messages queue. */
  busy?: boolean
  queue?: QueueItem[]
  onSteerQueued?: (id: string) => Promise<void>
  onTakeBackQueued?: (id: string) => Promise<string>
  /** The chat's running terminals, shown above the composer. */
  terminals?: TerminalItem[]
  onStopTerminal?: (name: string) => Promise<void>
  onRespond: (choice: number) => void
  onSwitchAgent: (name: string | null) => void
  lockedAgent?: string
  securityMode?: SecurityMode
  securityModeOverride?: Exclude<SecurityMode, 'default'> | null
  onSwitchSecurityMode?: (mode: SecurityMode) => void
  cwd?: string
  workspaceRoot?: string
  onSwitchCwd?: (path: string) => Promise<void>
  reasoningEffort?: ReasoningEffort
  reasoningEffortOverride?: ReasoningEffort | null
  inheritedReasoningEffort?: ReasoningEffort
  onSwitchReasoningEffort?: (effort: ReasoningEffortChoice) => void
  models?: ModelInfo[]
  model?: string
  modelOverride?: string | null
  inheritedModel?: string
  onSwitchModel?: (model: string | 'default') => void
  compactEmpty?: boolean
  inputPlaceholder?: string
  initialEntrance?: boolean
  onEntranceComplete?: () => void
  onOpenReviewChange?: (changeId: string) => void
}

export function ChatPanel({ chatName, messages, loading, streaming, busy = streaming, queue = [], onSteerQueued, onTakeBackQueued, terminals, onStopTerminal, pendingInput, session, agents, pendingAgent, onSend, onAbort, onRespond, onSwitchAgent, lockedAgent, securityMode = 'default', securityModeOverride, onSwitchSecurityMode, cwd = '.', workspaceRoot, onSwitchCwd, reasoningEffort = 'medium', reasoningEffortOverride = null, inheritedReasoningEffort = 'medium', onSwitchReasoningEffort, models = [], model = '', modelOverride = null, inheritedModel = '', onSwitchModel, compactEmpty = false, inputPlaceholder, initialEntrance = false, onEntranceComplete, onOpenReviewChange, onFork, onEdit }: Props) {
  // Switching to New Session clears useChat state in an effect. Mask the old
  // chat synchronously so it cannot flash inside the empty-session layout.
  const visibleMessages = chatName ? messages : []
  const visibleLoading = Boolean(chatName) && loading
  const visibleStreaming = Boolean(chatName) && streaming
  const visiblePendingInput = chatName ? pendingInput : null
  const permissionTool = visiblePendingInput
    ? visibleMessages.flatMap(message => message.blocks).reverse().find(block => block.type === 'tool_call' && block.result === undefined)
    : null
  const isEmpty = visibleMessages.length === 0 && !visibleLoading
  const showEmptyState = isEmpty && !compactEmpty
  const reduceMotion = useReducedMotion()
  const composerRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const [composerHeight, setComposerHeight] = useState(0)
  const [approvalHeight, setApprovalHeight] = useState(0)

  useEffect(() => {
    const composer = composerRef.current
    if (!composer || typeof ResizeObserver === 'undefined') return

    const measure = () => {
      const nextHeight = Math.ceil(composer.getBoundingClientRect().height)
      setComposerHeight(currentHeight => currentHeight === nextHeight ? currentHeight : nextHeight)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(composer)
    return () => observer.disconnect()
  }, [])

  const overlapComposer = !showEmptyState && !compactEmpty

  return (
    <div data-workspace-surface={chatName ? 'page' : 'shader'} data-workspace-kind="chat" data-empty={showEmptyState} className={cn(
      'relative z-10 flex h-full min-w-0 flex-1 flex-col transition-colors duration-500',
      showEmptyState ? 'overflow-x-hidden overflow-y-auto' : 'overflow-hidden',
      chatName ? 'bg-[var(--color-surface-page)]' : 'bg-transparent',
      compactEmpty && 'pointer-events-none',
    )}>

      {/* ── Full-screen gradient — only in empty state ── */}
      {/* ── Messages region — grows to flex-1 when messages arrive, 0 when empty ──
              The scroll track extends behind the composer to the panel edge, while
              equivalent content padding keeps the final message above the input.  */}
      <div
        className="relative min-h-0 overflow-hidden"
        style={{
          flexGrow: showEmptyState ? 0 : 1,
          flexShrink: 1,
          marginBottom: overlapComposer ? -composerHeight : 0,
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            opacity: showEmptyState ? 0 : 1,
            pointerEvents: showEmptyState || compactEmpty ? 'none' : 'auto',
            transition: 'opacity 0.4s ease',
          }}
        >
          <div ref={viewportRef} data-scroll-viewport className="caption-scroll-viewport model-selector-scrollbar h-full overflow-y-auto overflow-x-hidden">
            <div
              className="relative"
              style={{ minHeight: 'calc(100% - var(--caption-scroll-inset, 0px))', paddingBottom: overlapComposer ? composerHeight + approvalHeight : 0 }}
            >
              {visibleLoading && (
                <div className="pointer-events-none absolute inset-x-0 top-0 z-0">
                  <ChatHistorySkeleton reduceMotion={Boolean(reduceMotion)} />
                </div>
              )}
              {!visibleLoading && (
                <div className="relative z-10">
                  <ToolPermissionContext.Provider value={permissionTool?.type === 'tool_call' ? permissionTool : null}>
                    <MessageList messages={visibleMessages} chatName={chatName ?? undefined} cwd={cwd} onFork={onFork} onEdit={onEdit} onOpenReviewChange={onOpenReviewChange} />
                  </ToolPermissionContext.Provider>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Attachment growth consumes space above the empty composer. */}
      <div
        style={{
          flexGrow: showEmptyState ? 1 : 0,
          flexShrink: 0,
        }}
      />

      {overlapComposer && (
        <div
          aria-hidden="true"
          className="chat-bottom-fade pointer-events-none absolute bottom-0 left-0 right-2 z-10 h-36"
        />
      )}

      {/* ── Heading + input group ── */}
      <div
        ref={composerRef}
        className="pointer-events-none relative z-20 flex-shrink-0"
        style={{
          top: showEmptyState ? 'clamp(31px, 3.7vw, 37px)' : 0,
        }}
      >
        <motion.div
          layoutId="workspace-chat-input"
          className="relative z-10"
          initial={reduceMotion || !initialEntrance ? false : { opacity: 0, y: 18, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          onAnimationComplete={() => {
            if (initialEntrance) onEntranceComplete?.()
          }}
          transition={{
            opacity: reduceMotion ? { duration: 0 } : { duration: 0.38, delay: initialEntrance ? 0.2 : 0 },
            y: reduceMotion ? { duration: 0 } : { duration: 0.38, delay: initialEntrance ? 0.2 : 0, ease: [0.22, 1, 0.36, 1] },
            scale: reduceMotion ? { duration: 0 } : { duration: 0.38, delay: initialEntrance ? 0.2 : 0, ease: [0.22, 1, 0.36, 1] },
            layout: {
              type: 'tween',
              duration: 0.48,
              ease: [0.22, 1, 0.36, 1],
            },
          }}
        >
          <AnimatePresence>
            {showEmptyState && (
              <motion.div
                className="absolute inset-x-0 bottom-full z-0 flex justify-center px-6 pb-6"
                initial={reduceMotion
                  ? false
                  : initialEntrance
                    ? { opacity: 0, y: 20 }
                    : { opacity: 0 }}
                animate={initialEntrance ? { opacity: 1, y: 0 } : { opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={reduceMotion
                  ? { duration: 0 }
                  : {
                      duration: initialEntrance ? 0.42 : 0.48,
                      delay: initialEntrance ? 0.12 : 0,
                      ease: [0.22, 1, 0.36, 1],
                    }}
              >
                <EmptyState />
              </motion.div>
            )}
          </AnimatePresence>

          {!showEmptyState && <ScrollToBottomButton viewportRef={viewportRef} working={visibleStreaming || busy} />}
          <ChatInput
            onPriorityPanelHeightChange={setApprovalHeight}
            onSend={onSend}
            onAbort={onAbort}
            streaming={visibleStreaming}
            busy={busy}
            queue={queue}
            onSteerQueued={onSteerQueued}
            onTakeBackQueued={onTakeBackQueued}
            terminals={terminals}
            onStopTerminal={onStopTerminal}
            placeholder={inputPlaceholder ?? (showEmptyState ? 'Start a new session...' : 'Send a message…')}
            session={session}
            agents={agents}
            pendingAgent={pendingAgent}
            onSwitchAgent={onSwitchAgent}
            lockedAgent={lockedAgent}
            securityMode={securityMode}
            securityModeOverride={securityModeOverride}
            onSwitchSecurityMode={onSwitchSecurityMode
              ? mode => {
                  onSwitchSecurityMode(mode)
                }
              : undefined}
            cwd={cwd}
            workspaceRoot={workspaceRoot}
            onSwitchCwd={onSwitchCwd}
            reasoningEffort={reasoningEffort}
            reasoningEffortOverride={reasoningEffortOverride}
            inheritedReasoningEffort={inheritedReasoningEffort}
            onSwitchReasoningEffort={onSwitchReasoningEffort}
            models={models}
            model={model}
            modelOverride={modelOverride}
            inheritedModel={inheritedModel}
            onSwitchModel={onSwitchModel}
            priorityPanel={visiblePendingInput
              ? visiblePendingInput.options.length === 2 || visiblePendingInput.options[1] === 'Yes, and auto-accept for this turn'
                ? <ConfirmBanner pending={visiblePendingInput} onRespond={onRespond} />
                : <OptionPicker pending={visiblePendingInput} onRespond={onRespond} />
              : undefined}
          />
        </motion.div>
      </div>

      {/* Keep the bottom edge steady while attachments expand upward. */}
      <div
        style={{
          flexGrow: 0,
          flexBasis: showEmptyState ? 'max(0px, calc(50% - 3.5rem))' : 0,
          flexShrink: 0,
        }}
      />
    </div>
  )
}

function ChatHistorySkeleton({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <div
      role="status"
      aria-label="Loading conversation"
      className="mx-auto flex w-full max-w-[var(--content-width-reading)] flex-col gap-9 px-6 py-8"
    >
      <span className="sr-only">Loading conversation</span>

      <SkeletonMessage side="right" delay={0} reduceMotion={reduceMotion}>
        <SkeletonBar width="w-52" />
        <SkeletonBar width="w-32" subtle />
      </SkeletonMessage>

      <SkeletonMessage side="left" delay={0.08} reduceMotion={reduceMotion}>
        <SkeletonBar width="w-[72%]" />
        <SkeletonBar width="w-[88%]" />
        <SkeletonBar width="w-[58%]" subtle />
      </SkeletonMessage>

      <SkeletonMessage side="right" delay={0.16} reduceMotion={reduceMotion}>
        <SkeletonBar width="w-40" />
      </SkeletonMessage>

      <SkeletonMessage side="left" delay={0.24} reduceMotion={reduceMotion}>
        <SkeletonBar width="w-[84%]" />
        <SkeletonBar width="w-[67%]" />
        <div className="mt-2 h-16 w-[78%] rounded-xl bg-white/[0.018]" />
      </SkeletonMessage>
    </div>
  )
}

function SkeletonMessage({ side, delay, reduceMotion, children }: {
  side: 'left' | 'right'
  delay: number
  reduceMotion: boolean
  children: ReactNode
}) {
  const isUser = side === 'right'
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.4, delay, ease: 'easeOut' }}
      className={cn(
        'chat-skeleton-sheen relative overflow-hidden',
        isUser
          ? 'ml-auto flex w-fit min-w-48 max-w-[68%] flex-col gap-2 rounded-xl bg-white/[0.055] px-4 py-3'
          : 'flex w-full max-w-[92%] flex-col gap-2.5 py-1',
      )}
    >
      {children}
    </motion.div>
  )
}

function SkeletonBar({ width, subtle = false }: { width: string; subtle?: boolean }) {
  return (
    <span className={cn(
      'block h-2 rounded-full',
      width,
      subtle ? 'bg-white/[0.045]' : 'bg-white/[0.075]',
    )} />
  )
}

// ── Shared countdown hook ─────────────────────────────────────────────────────

function splitPrompt(prompt: string): { heading: string | null; body: string } {
  const match = prompt.match(/^(Allow tool:[^\r\n]*)\r?\n\r?\n([\s\S]*)$/)
  return match
    ? { heading: match[1], body: match[2] }
    : { heading: null, body: prompt }
}

function PromptText({ prompt }: { prompt: string }) {
  const { heading, body } = splitPrompt(prompt)
  if (!heading) return <>{body}</>

  return (
    <>
      <span className="font-semibold text-white/90">{heading}</span>
      <br />
      <span>{body}</span>
    </>
  )
}

// ── Runtime confirmation banner (Approve / This turn / Reject) ──────────────────────

export function ConfirmBanner({
  pending,
  onRespond,
}: {
  pending: PendingInput
  onRespond: (choice: number) => void
}) {
  const { prompt, options } = pending
  const { heading, body } = splitPrompt(prompt)

  return (
    <div className="flex max-h-56 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-3 pt-3.5">
        <div className="flex items-start gap-2.5">
          <ShieldAlert size={14} className="mt-0.5 text-white/40 flex-shrink-0" />
          <div className="min-w-0 flex-1">
            {heading && (
              <p className="text-[12px] leading-relaxed font-semibold text-white/90">
                {heading}
              </p>
            )}
            <div className={cn(heading && 'mt-0.5')}>
              <p className="min-w-0 flex-1 text-[12px] leading-relaxed text-white/70 whitespace-pre-wrap break-words">
                {body}
              </p>
            </div>
          </div>
        </div>
      </div>
              <div className="flex shrink-0 items-center justify-end gap-1 px-3.5 pb-4 pt-2">
                <button
                  onClick={() => onRespond(0)}
                  className="flex h-7 items-center gap-1 rounded-lg bg-[var(--color-status-success-surface-emphasis)] pl-2 pr-2.5 text-[12px] text-[var(--color-status-success-strong)] whitespace-nowrap transition-colors hover:bg-[var(--color-status-success-surface-strong)]"
                >
                  <Check size={11} /> Approve
                </button>
                {options[1] === 'Yes, and auto-accept for this turn' && <button
                  onClick={() => onRespond(1)}
                  className="flex h-7 items-center gap-1 rounded-lg bg-[var(--color-status-info-surface)] pl-2 pr-2.5 text-[12px] text-[var(--color-status-info)] whitespace-nowrap transition-colors hover:bg-[var(--color-status-info-surface-strong)] hover:text-[var(--color-status-info-strong)]"
                >
                  <ShieldCheck size={11} /> This turn
                </button>}
                <button
                  onClick={() => onRespond(options.length - 1)}
                  className="flex h-7 items-center gap-1 rounded-lg bg-[var(--color-status-danger-surface)] pl-2 pr-2.5 text-[12px] text-[var(--color-status-danger)] whitespace-nowrap transition-colors hover:bg-[var(--color-status-danger-surface-strong)] hover:text-[var(--color-status-danger-strong)]"
                >
                  <X size={11} /> Reject
                </button>
              </div>
    </div>
  )
}

// ── N-option picker (3+ options) ──────────────────────────────────────────────

function OptionPicker({
  pending,
  onRespond,
}: {
  pending: PendingInput
  onRespond: (choice: number) => void
}) {
  const { prompt, options } = pending

  return (
    <div className="flex max-h-56 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-3 pt-3.5">
        <div className="flex items-center gap-2 mb-2.5">
          <ShieldAlert size={13} className="text-white/40 flex-shrink-0" />
          <p className="min-w-0 text-[12px] leading-relaxed text-white/70 whitespace-pre-wrap break-words">
            <PromptText prompt={prompt} />
          </p>
        </div>
      </div>
        <div className="flex shrink-0 flex-wrap gap-1.5 px-3.5 pb-4 pt-2">
          {options.map((label, i) => (
            <button
              key={i}
              onClick={() => onRespond(i)}
              className="rounded-lg bg-white/[0.06] px-3 py-1 text-[12px] text-white/70 transition-colors hover:bg-white/[0.12] hover:text-white/90"
            >
              {label}
            </button>
          ))}
        </div>
    </div>
  )
}

const EMPTY_STATE_PROMPTS = [
  'What can I help with?',
  'What would you like to work on?',
  'What should we build?',
  'What can I take care of?',
  'Where should we begin?',
]

function EmptyState() {
  const promptId = useId()
  const promptIndex = [...promptId].reduce(
    (hash, character) => ((hash * 31) + character.charCodeAt(0)) >>> 0,
    0,
  ) % EMPTY_STATE_PROMPTS.length

  return (
    <div className="text-center">
      <div className="app-heading-blob empty-state-heading-blob">
        <h1 className="max-w-xl text-[clamp(1.875rem,4vw,2.5rem)] font-medium leading-tight tracking-[-0.035em] text-white/95">
          {EMPTY_STATE_PROMPTS[promptIndex]}
        </h1>
      </div>
    </div>
  )
}
