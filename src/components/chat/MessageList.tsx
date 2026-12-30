import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { LoaderCircle } from 'lucide-react'
import { type ChatMessage } from '#nubols/hooks/useChat'
import { useTailFirst } from '#nubols/hooks/useTailFirst'
import { hookRow, startsHookTurn, turnReplies } from '#nubols/lib/turns'
import { RunningText } from '#nubols/components/ui/running-text'
import { MessageBubble } from './MessageBubble'
import { cn } from '#nubols/lib/utils'
import type { RowsInView } from '#nubols/lib/chatWindow'
import { completedTurnWorkspaceChanges } from '#nubols/lib/turnWorkspaceChanges'
import { DETACH_BOTTOM_EVENT, FOLLOW_BOTTOM_EVENT } from './ScrollToBottomButton'

/** The rest of a long chat, loaded a page at a time around the reader (useChatWindow). */
export interface OlderMessages {
  hasMore: boolean
  loading: boolean
  /** Loads the page above, and adds it once the view is `still`; `view` tells which rows are near the screen then. */
  load: (view?: () => RowsInView, still?: () => Promise<void>) => void | Promise<void>
  /** The rows end before the chat's latest messages. */
  away?: boolean
  /** Some rows are from further up than the latest messages. */
  apart?: boolean
  loadingNewer?: boolean
  loadNewer?: () => void | Promise<void>
  /** Shows the chat from the prompt at this history index. */
  jump?: (index: number) => Promise<boolean>
  /** Shows only the latest messages again. */
  toEnd?: () => void
  /** The rows above this one are far off the screen. */
  dropBefore?: (id: string) => void
}

interface Props {
  older?: OlderMessages
  /** Height of what covers the end of the chat (composer, panel): a chat at its end stays there when it changes. */
  bottomInset?: number
  /** A turn is running or about to: a hook row at the end is waiting for its reply. */
  working?: boolean
  chatName?: string
  cwd?: string
  onFork?: (message: ChatMessage) => Promise<void>
  onEdit?: (message: ChatMessage, content: string) => Promise<void>
  messages: ChatMessage[]
  onOpenReviewChange?: (changeId: string) => void
}

/** Rows this many screens away are dropped; a page loads within one. */
const KEEP_SCREENS = 4
/** The view has come to rest: rows above it can go without cutting a swipe short. */
const REST_MS = 300
/** A swipe has ended: the finger is up and the view has not moved for this long. */
const SWIPE_REST_MS = 120
/** Pages load this many screens ahead under a finger, as they wait for the swipe to end. */
const SWIPE_AHEAD = 3

/** Follow-bottom spring, critically damped. It is soft near the end, so the
 *  lines of a streaming reply blend into one steady glide instead of a push
 *  each, and firmer the further behind it is. */
const FOLLOW_SOFT = 6
const FOLLOW_FIRM = 16
const followStrength = (distance: number) => Math.min(FOLLOW_FIRM, FOLLOW_SOFT + Math.max(0, distance - 56) / 16)

export function MessageList({ messages, older, bottomInset = 0, working = false, chatName, cwd, onFork, onEdit, onOpenReviewChange }: Props) {
  // A swipe glides on after the finger is lifted, and iPhones then ignore a
  // scrollTop written to keep the rows in place. So rows above wait for its end.
  const swipeRef = useRef({ touch: false, moving: false, timer: 0, waiting: [] as (() => void)[] })
  const moving = useCallback(() => swipeRef.current.moving, [])
  const still = useCallback(() => new Promise<void>(resolve => {
    if (swipeRef.current.moving) swipeRef.current.waiting.push(resolve)
    else resolve()
  }), [])
  const { start, end, showAll } = useTailFirst(messages, moving)
  const startRef = useRef(start)
  useLayoutEffect(() => { startRef.current = start })
  const listRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<number | null>(null)
  const lastFrameRef = useRef<number | null>(null)
  const velocityRef = useRef(0)
  const positionRef = useRef(0)
  const mountedRef = useRef(false)
  const lastUserIdRef = useRef<string | undefined>(undefined)
  const pinnedToBottomRef = useRef(true)
  const userDetachedRef = useRef(false)
  // Older pages load only once the user has scrolled the chat.
  const userScrolledRef = useRef(false)
  // A finger is on the chat. Phones stretch the view past its end while one is
  // (and spring it back after): writing scrollTop then cuts the stretch short.
  const touchingRef = useRef(false)
  const lastScrollTopRef = useRef(0)
  const lastScrollHeightRef = useRef(0)
  const revealFrameRef = useRef<number | null>(null)
  // Rows are added and dropped above the ones on screen: the first row on
  // screen stays where it was, wherever the browser's own scroll anchoring
  // already put it.
  const anchorRef = useRef<{ first: string; id: string; top: number } | null>(null)
  const olderRef = useRef(older)
  useLayoutEffect(() => { olderRef.current = older })
  const apartRef = useRef(false)
  useLayoutEffect(() => { apartRef.current = Boolean(older?.apart) })
  const [revealOrder, setRevealOrder] = useState<Record<string, number> | null>(null)
  const reduceMotion = useReducedMotion()
  const latestAssistantId = [...messages].reverse().find(message => message.role === 'assistant')?.id
  const lastUserIndex = messages.map(message => message.role).lastIndexOf('user')
  const away = Boolean(older?.away)
  const editableUserId = !away && lastUserIndex >= 0 && messages[lastUserIndex].historyStartIndex !== undefined && !messages[lastUserIndex].commandInput &&
    !messages[lastUserIndex].steered &&
    !messages.slice(lastUserIndex + 1).some(message => message.blocks.some(block => block.type === 'tool_call'))
    ? messages[lastUserIndex].id : undefined
  const messageIds = messages.map(message => message.id).join('\u0000')
  const turnChangesByMessageId = useMemo(() => completedTurnWorkspaceChanges(messages), [messages])
  // Only a turn's last reply has the actions and the time: a turn runs until
  // the user's next message, notice replies included. Its copy takes every
  // reply's text, and hovering any reply in the turn shows them.
  const turns = useMemo(() => turnReplies(messages, working && !away), [messages, working, away])
  const [hoveredTurn, setHoveredTurn] = useState<string | null>(null)

  const viewport = useCallback(() =>
    bottomRef.current?.closest<HTMLElement>('[data-scroll-viewport]') ?? null,
  [])

  const stopFollowing = useCallback(() => {
    userScrolledRef.current = true
    userDetachedRef.current = true
    pinnedToBottomRef.current = false
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current)
      frameRef.current = null
    }
    lastFrameRef.current = null
    velocityRef.current = 0
  }, [])

  const followBottom = useCallback((immediate = false) => {
    const element = viewport()
    if (!element) return

    if (immediate) {
      if (touchingRef.current) return
      element.scrollTop = element.scrollHeight - element.clientHeight
      velocityRef.current = 0
      return
    }
    if (frameRef.current !== null) return

    const step = (time: number) => {
      const current = viewport()
      if (!current) {
        frameRef.current = null
        lastFrameRef.current = null
        return
      }

      const destination = Math.max(0, current.scrollHeight - current.clientHeight)
      // Held, or springing back from a stretch past the end: let the phone
      // finish, then follow from wherever it settles.
      if (touchingRef.current || current.scrollTop > destination + 0.5) {
        lastFrameRef.current = null
        velocityRef.current = 0
        frameRef.current = window.requestAnimationFrame(step)
        return
      }
      const distance = destination - current.scrollTop
      // A slow frame advances at most 40 ms, so a long pause slows the glide
      // instead of making it leap.
      const elapsed = lastFrameRef.current === null ? 16 : Math.min(40, time - lastFrameRef.current)
      lastFrameRef.current = time

      if (Math.abs(distance) <= 0.5 && Math.abs(velocityRef.current) < 20) {
        current.scrollTop = destination
        frameRef.current = null
        lastFrameRef.current = null
        velocityRef.current = 0
        return
      }

      // A critically damped spring: it starts from rest and keeps its speed
      // when more text arrives mid-scroll, so new lines glide in instead of
      // jolting. Sub-steps keep it stable through long frames.
      // scrollTop reads back in whole pixels; keep the exact position while
      // nothing else has moved the view.
      let position = Math.abs(positionRef.current - current.scrollTop) < 1 ? positionRef.current : current.scrollTop
      let velocity = velocityRef.current
      for (let remaining = elapsed; remaining > 0; remaining -= 8) {
        const dt = Math.min(8, remaining) / 1000
        const strength = followStrength(destination - position)
        velocity += (strength * strength * (destination - position) - 2 * strength * velocity) * dt
        position = Math.min(destination, position + velocity * dt)
      }
      velocityRef.current = position >= destination ? 0 : velocity
      positionRef.current = position
      current.scrollTop = position
      frameRef.current = window.requestAnimationFrame(step)
    }

    frameRef.current = window.requestAnimationFrame(step)
  }, [viewport])

  const rowTop = useCallback((id: string) =>
    listRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`)?.getBoundingClientRect().top,
  [])
  /** The first row that ends below this height. The rows are in order: a few looks find it. */
  const rowBelow = useCallback((y: number) => {
    const rows = listRef.current?.querySelectorAll<HTMLElement>('[data-message-id]')
    if (!rows?.length) return undefined
    let low = 0, high = rows.length - 1
    while (low < high) {
      const middle = (low + high) >> 1
      if (rows[middle].getBoundingClientRect().bottom > y) high = middle
      else low = middle + 1
    }
    return { row: rows[low], first: rows[0] }
  }, [])
  const noteAnchor = useCallback(() => {
    const found = rowBelow(viewport()?.getBoundingClientRect().top ?? 0)
    anchorRef.current = found ? { first: found.first.dataset.messageId!, id: found.row.dataset.messageId!, top: found.row.getBoundingClientRect().top } : null
  }, [rowBelow, viewport])
  /** The rows still near the screen, to drop the others. Asked right before rows change: the view may have moved since its last scroll event. */
  const rowsInView = useCallback((): RowsInView => {
    noteAnchor()
    const view = viewport()?.getBoundingClientRect()
    if (!view) return {}
    const far = KEEP_SCREENS * Math.max(600, view.height)
    return { first: rowBelow(view.top - far)?.row.dataset.messageId, last: rowBelow(view.bottom + far)?.row.dataset.messageId }
  }, [rowBelow, noteAnchor, viewport])
  // Near the top, the previous page loads; a first page shorter than the
  // view loads more until it scrolls.
  const loadNearEdges = useCallback(() => {
    const element = viewport()
    const current = olderRef.current
    const near = Math.max(600, element?.clientHeight ?? 0) * (swipeRef.current.touch ? SWIPE_AHEAD : 1)
    if (element && current?.away && !current.loading && !current.loadingNewer &&
      element.scrollHeight - element.clientHeight - element.scrollTop < near) {
      void current.loadNewer?.()
      return
    }
    // The loaded messages come first.
    if (startRef.current > 0) {
      if (element && userScrolledRef.current && element.scrollTop < near) void still().then(() => { noteAnchor(); flushSync(showAll) })
      return
    }
    if (!element || !current?.hasMore || current.loading || current.loadingNewer) return
    if (!userScrolledRef.current && element.scrollHeight > element.clientHeight + 1) return
    if (element.scrollTop < near) void current.load(rowsInView, still)
  }, [showAll, viewport, rowsInView, noteAnchor, still])

  useLayoutEffect(() => {
    const anchor = anchorRef.current
    const element = viewport()
    const moved = anchor && messages[start]?.id !== anchor.first
    if (moved && element && mountedRef.current && pinnedToBottomRef.current && frameRef.current === null) {
      // At rest at its end: that is exact, while a row may still be entering.
      followBottom(true)
      positionRef.current = element.scrollTop
      lastScrollTopRef.current = element.scrollTop
    } else if (moved && element) {
      const top = rowTop(anchor.id)
      if (top !== undefined && top !== anchor.top) {
        element.scrollTop += top - anchor.top
        positionRef.current = element.scrollTop
        lastScrollTopRef.current = element.scrollTop
      }
    }
    noteAnchor()
  }, [messages, start, followBottom, noteAnchor, rowTop, viewport])

  useEffect(() => {
    if (!older?.loading && !older?.loadingNewer) loadNearEdges()
  }, [older?.hasMore, older?.away, older?.loading, older?.loadingNewer, messages.length, start, loadNearEdges])

  const wasAwayRef = useRef(false)
  useLayoutEffect(() => {
    // The rows end before the latest messages: there is no end to follow.
    if (away) {
      wasAwayRef.current = true
      mountedRef.current = true
      return
    }
    const userId = [...messages].reverse().find(message => message.role === 'user')?.id
    const newUserMessage = mountedRef.current && userId !== undefined && userId !== lastUserIdRef.current
    lastUserIdRef.current = userId
    const cameBack = wasAwayRef.current
    wasAwayRef.current = false
    // Reached by scrolling down: the rows go on, nothing moves.
    if (cameBack && apartRef.current) return
    if (newUserMessage || cameBack) {
      userDetachedRef.current = false
      pinnedToBottomRef.current = true
      followBottom(true)
      lastScrollTopRef.current = viewport()?.scrollTop ?? 0
    } else if (!mountedRef.current) followBottom(true)
    else if (pinnedToBottomRef.current) followBottom()
    mountedRef.current = true
  }, [messages, away, followBottom, viewport])

  // The composer grew a line or its panel opened: a chat at its end follows at
  // once, in the same frame, so its last lines are not covered.
  // So does one that only stopped following, because of a click in it, and
  // still showed its end before the room grew.
  const insetRef = useRef(bottomInset)
  useLayoutEffect(() => {
    const grown = bottomInset - insetRef.current
    insetRef.current = bottomInset
    const element = viewport()
    if (!mountedRef.current || !element) return
    const distance = element.scrollHeight - element.clientHeight - element.scrollTop
    if (pinnedToBottomRef.current || (grown > 0 && distance - grown <= 2)) followBottom(true)
  }, [bottomInset, followBottom, viewport])

  useEffect(() => {
    const element = viewport()
    if (!element) return
    lastScrollTopRef.current = element.scrollTop
    lastScrollHeightRef.current = element.scrollHeight

    let rest = 0
    const drop = () => {
      const first = rowsInView().first
      if (first && !touchingRef.current && !swipeRef.current.moving && frameRef.current === null && startRef.current === 0) flushSync(() => olderRef.current?.dropBefore?.(first))
    }
    const swipe = swipeRef.current
    const endSwipe = () => {
      window.clearTimeout(swipe.timer)
      swipe.timer = window.setTimeout(() => {
        if (touchingRef.current) return
        // Stretched past the top: it springs back first.
        if (element.scrollTop < 0) { endSwipe(); return }
        swipe.moving = false
        for (const go of swipe.waiting.splice(0)) go()
      }, SWIPE_REST_MS)
    }
    const updatePinnedState = () => {
      if (swipe.moving && !touchingRef.current) endSwipe()
      noteAnchor()
      loadNearEdges()
      window.clearTimeout(rest)
      rest = window.setTimeout(drop, REST_MS)
      const distanceFromBottom = element.scrollHeight - element.clientHeight - element.scrollTop
      const movedUp = element.scrollTop < lastScrollTopRef.current - 1 && element.scrollHeight === lastScrollHeightRef.current
      lastScrollTopRef.current = element.scrollTop
      lastScrollHeightRef.current = element.scrollHeight
      if (olderRef.current?.away) {
        userDetachedRef.current = true
        pinnedToBottomRef.current = false
        return
      }

      if (userDetachedRef.current) {
        // Still held: the finger decides, even at (or past) the end.
        if (touchingRef.current) return
        if (distanceFromBottom <= 2) {
          userDetachedRef.current = false
          pinnedToBottomRef.current = true
        } else {
          pinnedToBottomRef.current = false
        }
        return
      }
      // Far from the end without the view having moved up: the chat grew before
      // the browser reported the list's own scroll. It still follows its end.
      if (distanceFromBottom <= 48) pinnedToBottomRef.current = true
      else if (movedUp) pinnedToBottomRef.current = false
    }
    const takeScrollControl = () => stopFollowing()
    const startTouch = () => {
      touchingRef.current = true
      swipe.touch = true
      swipe.moving = true
      window.clearTimeout(swipe.timer)
      stopFollowing()
    }
    const endTouch = () => {
      touchingRef.current = false
      endSwipe()
      updatePinnedState()
      if (pinnedToBottomRef.current) followBottom()
    }
    const takeUpwardWheelControl = (event: WheelEvent) => {
      if (event.deltaY < 0) stopFollowing()
    }
    const takeKeyboardControl = (event: KeyboardEvent) => {
      if (
        event.key === 'ArrowUp'
        || event.key === 'PageUp'
        || event.key === 'Home'
        || event.key === ' '
      ) {
        stopFollowing()
      }
    }

    // The scroll-to-bottom button: follow the latest message again.
    // A tap can land while touch momentum still scrolls the view; iOS then
    // fights every programmatic step. Hiding overflow for a frame ends the
    // momentum before the glide starts.
    let momentumFrame: number | null = null
    const resumeFollowing = () => {
      // Its end is not on the list: there is nothing to glide through.
      if (olderRef.current?.away) {
        flushSync(() => olderRef.current?.toEnd?.())
        return
      }
      userDetachedRef.current = false
      pinnedToBottomRef.current = true
      if (momentumFrame !== null) return
      const overflow = element.style.overflowY
      element.style.overflowY = 'hidden'
      momentumFrame = window.requestAnimationFrame(() => {
        momentumFrame = null
        element.style.overflowY = overflow
        positionRef.current = element.scrollTop
        velocityRef.current = 0
        followBottom()
      })
    }

    // Something is about to scroll to a message: it has to be there.
    const detach = () => {
      if (startRef.current > 0) flushSync(showAll)
      stopFollowing()
    }

    updatePinnedState()
    element.addEventListener(FOLLOW_BOTTOM_EVENT, resumeFollowing)
    element.addEventListener(DETACH_BOTTOM_EVENT, detach)
    element.addEventListener('scroll', updatePinnedState, { passive: true })
    element.addEventListener('wheel', takeUpwardWheelControl, { passive: true })
    element.addEventListener('touchstart', startTouch, { passive: true })
    element.addEventListener('touchend', endTouch, { passive: true })
    element.addEventListener('touchcancel', endTouch, { passive: true })
    element.addEventListener('pointerdown', takeScrollControl, { passive: true })
    element.addEventListener('keydown', takeKeyboardControl)
    return () => {
      window.clearTimeout(rest)
      window.clearTimeout(swipe.timer)
      swipe.moving = false
      for (const go of swipe.waiting.splice(0)) go()
      if (momentumFrame !== null) {
        window.cancelAnimationFrame(momentumFrame)
        element.style.overflowY = ''
      }
      element.removeEventListener(FOLLOW_BOTTOM_EVENT, resumeFollowing)
      element.removeEventListener(DETACH_BOTTOM_EVENT, detach)
      element.removeEventListener('scroll', updatePinnedState)
      element.removeEventListener('wheel', takeUpwardWheelControl)
      element.removeEventListener('touchstart', startTouch)
      element.removeEventListener('touchend', endTouch)
      element.removeEventListener('touchcancel', endTouch)
      touchingRef.current = false
      element.removeEventListener('pointerdown', takeScrollControl)
      element.removeEventListener('keydown', takeKeyboardControl)
    }
  }, [followBottom, stopFollowing, viewport, noteAnchor, loadNearEdges, rowsInView, showAll])

  useLayoutEffect(() => {
    if (reduceMotion) {
      revealFrameRef.current = window.requestAnimationFrame(() => {
        setRevealOrder({})
        revealFrameRef.current = null
      })
      return () => {
        if (revealFrameRef.current !== null)
          window.cancelAnimationFrame(revealFrameRef.current)
      }
    }

    revealFrameRef.current = window.requestAnimationFrame(() => {
      const list = listRef.current
      const scrollViewport = viewport()
      if (!list || !scrollViewport) return

      const viewportRect = scrollViewport.getBoundingClientRect()
      const visible = Array.from(list.querySelectorAll<HTMLElement>('[data-message-id]'))
        .filter(element => {
          const rect = element.getBoundingClientRect()
          return rect.bottom >= viewportRect.top && rect.top <= viewportRect.bottom + 24
        })
        .sort((left, right) => left.getBoundingClientRect().top - right.getBoundingClientRect().top)

      const order: Record<string, number> = {}
      visible.forEach((element, index) => {
        const id = element.dataset.messageId
        if (id) order[id] = index
      })
      setRevealOrder(order)
      revealFrameRef.current = null
    })

    return () => {
      if (revealFrameRef.current !== null)
        window.cancelAnimationFrame(revealFrameRef.current)
    }
  }, [messageIds, reduceMotion, viewport])

  useEffect(() => {
    const list = listRef.current
    if (!list || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (pinnedToBottomRef.current) followBottom()
    })
    observer.observe(list)
    const scrollContent = viewport()?.firstElementChild
    if (scrollContent) observer.observe(scrollContent)
    const scroller = viewport()
    if (scroller) observer.observe(scroller)
    return () => observer.disconnect()
  }, [followBottom, viewport])

  useEffect(() => () => {
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current)
    if (revealFrameRef.current !== null) window.cancelAnimationFrame(revealFrameRef.current)
  }, [])

  return (
    <div ref={listRef} onMouseLeave={() => setHoveredTurn(null)} className="mx-auto flex w-full min-w-0 max-w-[var(--content-width-reading)] flex-col gap-8 overflow-x-hidden overflow-y-hidden px-4 py-8 max-sm:pt-[calc(var(--page-top)+var(--page-button)+1rem)] sm:px-6">
      {/* Also for loaded messages that are not drawn yet: they wait for a swipe to end. */}
      {(older?.hasMore || start > 0) && (
        <PageLoading label={older?.loading || start > 0 ? 'Loading earlier messages…' : undefined} />
      )}
      {messages.map((msg, index) => {
        if (index < start) return null
        const previous = messages[index - 1]
        if (msg.role === 'assistant' && msg.blocks.length === 0 && previous?.event === 'compaction') return null
        // A steered message joins the running turn: it never starts one.
        const startsTurn = msg.role === 'assistant' && previous?.role === 'user' && !previous.steered &&
          (!previous.commandInput || msg.blocks.length > 0)
        // Everything until the user's next message is one turn under one
        // "Worked for", including replies to notices that arrived after the
        // agent had answered. Its time is the agent's active stretches
        // added up, not the idle wait between them.
        const turnStartedAtMs = previous?.createdAtMs ?? msg.createdAtMs
        const turnSpans: { startedAtMs: number; endedAtMs?: number }[] = []
        let turnWorking = false
        if (startsTurn && turnStartedAtMs) {
          let span = { startedAtMs: turnStartedAtMs, endedAtMs: undefined as number | undefined }
          turnSpans.push(span)
          for (let cursor = index; cursor < messages.length; cursor++) {
            const candidate = messages[cursor]
            if (cursor > index && candidate.role === 'user' && !candidate.steered) break
            if (cursor > index && startsHookTurn(messages, cursor) && candidate.createdAtMs) {
              span = { startedAtMs: candidate.createdAtMs, endedAtMs: undefined }
              turnSpans.push(span)
            }
            if (candidate.streaming || candidate.cachedLive) turnWorking = true
            const at = candidate.completedAtMs ?? candidate.createdAtMs
            if (at) span.endedAtMs = Math.max(span.endedAtMs ?? at, at)
          }
        }
        const followsToolOnlyAssistant =
          msg.role === 'assistant' &&
          msg.blocks.some(block => block.type === 'text') &&
          previous?.role === 'assistant' &&
          previous.blocks.some(block => block.type === 'tool_call') &&
          !previous.blocks.some(block => block.type === 'text')
        // Hooks in a row stack like tool rows instead of message gaps, and
        // the reply right after a hook row (text or a tool row) keeps the
        // tool rows' spacing too.
        const followsHook = hookRow(previous) && (hookRow(msg) || msg.role === 'assistant')
        // A notice after a reply in the same turn sits like a tool row after
        // text in one reply.
        // Not under a reply that keeps its footer (copy, feedback, time):
        // that happens when the notice's own run wrote no reply, and the
        // row would sit on the footer.
        const previousKeepsFooter = previous?.role === 'assistant' && turns.lastReply.get(turns.keyOf.get(previous.id) ?? '') === previous.id
        const hookInTurn = hookRow(msg) && previous?.role === 'assistant' && !followsToolOnlyAssistant && !previousKeepsFooter
        const turnLastReply = msg.role === 'assistant' && turns.lastReply.get(turns.keyOf.get(msg.id) ?? '') === msg.id
        const visibleOrder = revealOrder?.[msg.id]
        const revealReady = revealOrder !== null


        return (
          <motion.div
            key={msg.id}
            data-message-id={msg.id}
            onMouseEnter={() => setHoveredTurn(msg.role === 'user' ? null : turns.keyOf.get(msg.id) ?? null)}
            // A turn rejoined after a reload was already on screen, and rows
            // filled in above or paged in are off it: no entrance.
            initial={reduceMotion || msg.replayUntilMs || index < end || (older?.apart && msg.historyStartIndex !== undefined) ? false : { opacity: 0, y: 3, filter: 'blur(2px)' }}
            animate={revealReady
              ? { opacity: 1, y: 0, filter: 'blur(0px)' }
              : { opacity: 0, y: 3, filter: 'blur(2px)' }}
            transition={{
              duration: reduceMotion ? 0 : visibleOrder === undefined ? 0.18 : 0.52,
              delay: reduceMotion || visibleOrder === undefined ? 0 : Math.min(visibleOrder, 7) * 0.075,
              ease: [0.22, 1, 0.36, 1],
            }}
            className={cn('min-w-0 max-w-full', followsToolOnlyAssistant && '-mt-6', followsHook && '-mt-7', hookInTurn && '-mt-6')}
          >
            {startsTurn && turnSpans.length > 0 && (
              <TurnDurationHeader spans={turnSpans} working={turnWorking} />
            )}
            <MessageBubble
              chatName={chatName} cwd={cwd} onFork={onFork} onEdit={onEdit} canEdit={msg.id === editableUserId}
              message={msg}
              isLatestAssistant={msg.id === latestAssistantId}
              showActions={(msg.role !== 'assistant' || turnLastReply) && !msg.cachedLive}
              revealActions={turnLastReply && hoveredTurn === turns.keyOf.get(msg.id)}
              copyText={turnLastReply ? turns.copyText.get(msg.id) : undefined}
              turnChanges={turnChangesByMessageId.get(msg.id)}
              onOpenReviewChange={onOpenReviewChange}
            />
          </motion.div>
        )
      })}
      {older?.away && <PageLoading label={older.loadingNewer ? 'Loading later messages…' : undefined} />}
      <div ref={bottomRef} />
    </div>
  )
}

/** The line where a page of messages is loading, like "Thinking". Its room is there before and after, so nothing moves. */
function PageLoading({ label }: { label?: string }) {
  return (
    <div role="status" aria-label={label} data-page-loading className="flex h-7 items-center justify-center gap-2 text-sm leading-7 max-sm:text-base">
      {label && <>
        <LoaderCircle aria-hidden="true" className="size-[1.1em] shrink-0 animate-spin text-[var(--color-text-muted)]" />
        <RunningText text={label} />
      </>}
    </div>
  )
}

function TurnDurationHeader({
  spans,
  working,
}: {
  spans: { startedAtMs: number; endedAtMs?: number }[]
  working: boolean
}) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!working) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [working])

  // The last stretch runs until now while the agent works.
  const totalMs = spans.reduce((sum, span, i) => {
    const end = working && i === spans.length - 1 ? now : (span.endedAtMs ?? span.startedAtMs)
    return sum + Math.max(0, end - span.startedAtMs)
  }, 0)
  const totalSeconds = Math.floor(totalMs / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60

  return (
    <div className="mobile-secondary mb-3 w-full select-none border-b border-[var(--color-border-subtle)] text-ui-xs leading-5 text-white/35">
      <span className="whitespace-nowrap">
        {working ? 'Working' : 'Worked'} for {minutes}m {seconds}s
      </span>
    </div>
  )
}
