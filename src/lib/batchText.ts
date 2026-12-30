import { REPLAY_WINDOW_MS } from './streamReveal'

interface StreamEvent { type: string; content?: unknown; status?: unknown }

/** Events that end a reply whose text may still be on its way to the screen. */
const ENDS = new Set(['hook_end', 'background_end', 'live_run_end'])

/** How often streamed text is shown. Its words fade in one after another over that time. */
export const TEXT_BATCH_MS = 50
/** A pause this long between two pieces means the text comes in bursts. */
const BURST_PAUSE_MS = 100
/** A burst is spread over the longest pause seen in this time, */
const PAUSE_MEMORY_MS = 1500
/** but never over more than this, which is as far as the text can trail the model. */
export const MAX_SPREAD_MS = 600
/** More text than this at once is not a model writing: it shows without waiting. */
export const MAX_PACED_CHARACTERS = 1500

/**
 * Shows streamed text (or thinking) at an even pace.
 *
 * What arrives within TEXT_BATCH_MS is joined into one event, so a fast model
 * does not make the app render for every few letters. Some models send a few
 * lines at once and then nothing for half a second; those lines are let out
 * bit by bit over the pause that is likely to follow, so lines, list marks and
 * table rows appear one after another too, not just their words. Text that
 * already arrives steadily is not held back.
 *
 * The first text, and any other event, goes through at once and in order. Only
 * the end of a reply waits for the text before it: showing the rest at once
 * would make the chat jump by a few lines just as the reply ends.
 * `replay`: the stream opens with text written before, shown at once.
 */
export function batchText<T extends StreamEvent>(onEvent: (event: T) => void, { replay = false } = {}) {
  let waiting: T | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const steadyUntil = replay ? performance.now() + REPLAY_WINDOW_MS : 0
  let lastArrival: number | null = null
  let lastTick = 0
  /** When the waiting text should have been let out. */
  let due = 0
  let pauses: { at: number; length: number }[] = []
  /** The end of the reply, and what came after it, waiting for its text. */
  const held: T[] = []
  let onFinished: (() => void) | null = null

  const flush = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    const event = waiting
    waiting = null
    if (event) onEvent(event)
    for (const next of held.splice(0)) onEvent(next)
  }
  /** All the text is shown: now its end, and what followed. */
  const drained = () => {
    for (const next of held.splice(0)) push(next)
    if (waiting) return
    const finished = onFinished
    onFinished = null
    finished?.()
  }
  const arrived = (now: number) => {
    const pause = lastArrival === null ? 0 : now - lastArrival
    lastArrival = now
    if (pause < BURST_PAUSE_MS || now < steadyUntil) return
    pauses = [...pauses.filter(({ at }) => now - at < PAUSE_MEMORY_MS), { at: now, length: pause }]
    due = now + Math.min(MAX_SPREAD_MS, Math.max(...pauses.map(({ length }) => length)))
  }
  /** Lets out the share of the waiting text that this moment is due. */
  const release = (now: number) => {
    const event = waiting!
    const text = event.content as string
    const left = due - lastTick
    const share = left > 0 && text.length <= MAX_PACED_CHARACTERS ? (now - lastTick) / left : 1
    lastTick = now
    const cut = share >= 1 ? text.length : wordEnd(text, Math.ceil(text.length * share))
    waiting = cut < text.length ? { ...event, content: text.slice(cut) } : null
    onEvent(cut < text.length ? { ...event, content: text.slice(0, cut) } : event)
  }
  const tick = () => {
    timer = null
    if (!waiting) return
    timer = setTimeout(tick, TEXT_BATCH_MS)
    release(performance.now())
    if (!waiting) drained()
  }
  const push = (event: T) => {
    if (waiting && (held.length > 0 || (ENDS.has(event.type) && event.status !== 'cancelled'))) {
      held.push(event)
      return
    }
    if ((event.type !== 'text' && event.type !== 'thinking') || typeof event.content !== 'string') {
      flush()
      lastArrival = null
      onEvent(event)
      return
    }
    const now = performance.now()
    arrived(now)
    if (waiting?.type === event.type) {
      waiting = { ...waiting, content: `${waiting.content as string}${event.content}` }
      return
    }
    if (waiting) flush()
    waiting = event
    if (timer !== null) return
    // Nothing was shown for a while: this piece starts now, as if a tick had just passed.
    lastTick = now - TEXT_BATCH_MS
    timer = setTimeout(tick, TEXT_BATCH_MS)
    release(now)
  }
  /** The stream is over: calls `done` once all its text is shown. */
  const finish = (done: () => void) => {
    if (waiting) onFinished = done
    else done()
  }
  /** Shows what is left at once; the end that was waiting for it no longer comes. */
  const stop = () => {
    onFinished = null
    flush()
  }
  return { push, flush, finish, stop }
}

/** The end of the word at `index`, so text is not cut inside one. */
function wordEnd(text: string, index: number): number {
  const rest = text.slice(index).search(/\s/)
  if (rest >= 0 && rest <= 40) return index + rest
  // No spaces nearby, as in Chinese: only keep a character's two halves together.
  return /[\uD800-\uDBFF]/.test(text[index - 1] ?? '') ? index + 1 : index
}
