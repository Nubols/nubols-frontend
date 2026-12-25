/**
 * Streamed answers show each word as it arrives, fading it in. A chunk's
 * words start their fades evenly spaced over the time since the previous
 * chunk, so text arriving in uneven bursts reads at a steady cadence; the
 * spread never exceeds CHUNK_SPREAD_MS, so the fade trails the stream by at
 * most that much. Words are laid out the moment they arrive.
 */

/** How long one word takes to fade in. */
export const WORD_FADE_MS = 320
/** Gap between fade starts when the arrival rate is unknown (the first chunk). */
export const WORD_STAGGER_MS = 12
/** Slowest cadence: after a pause, words still follow each other quickly. */
export const MAX_WORD_GAP_MS = 40
/** The last word of a chunk starts fading at most this long after it arrived. */
export const CHUNK_SPREAD_MS = 250
/**
 * Words that start fading this close together share one element. The eye
 * cannot tell them apart, and each element has an animation of its own.
 */
export const FADE_GROUP_MS = 40
/**
 * Most words that may fade at once; past it, new ones show without a fade.
 * Every fading word is an element with an animation of its own, so a long
 * answer arriving in one burst would otherwise take hundreds of MB. It is
 * about 900 words a second, more than models write.
 */
export const MAX_FADING_WORDS = 300

// A minimal hast shape: enough to walk the tree react-markdown builds.
interface HastText { type: 'text'; value: string }
interface HastElement { type: 'element'; tagName: string; properties?: Record<string, unknown>; children: HastNode[] }
type HastNode = HastText | HastElement | { type: string; children?: HastNode[] }

/**
 * After a reload the runtime replays the running turn from its start in one
 * burst. Text that arrives this soon after reconnecting was already written,
 * so it shows at once; only live text after it fades in.
 */
export const REPLAY_WINDOW_MS = 300

export interface FadeTimeline {
  /** When each word starts fading in, by its position in the answer. */
  starts: number[]
  /** When the previous chunk arrived. */
  lastArrival: number | null
  /** Words that arrive before this time (performance.now()) show without a fade. */
  instantUntil: number
  /** When the last word of the text before this one starts fading in. */
  after?: number
  /** Words given a fade lately, shared by all the pieces of one answer. */
  recent: { at: number; words: number }[]
}

export const createFadeTimeline = (instantUntil = 0): FadeTimeline => ({ starts: [], lastArrival: null, instantUntil, recent: [] })

/** A timeline for the text after `previous`, going on at its cadence. */
export const continueFadeTimeline = (previous: FadeTimeline): FadeTimeline => ({
  starts: [], lastArrival: previous.lastArrival, instantUntil: previous.instantUntil, after: previous.starts.at(-1) ?? previous.after, recent: previous.recent,
})

export interface WordFadeClock {
  timeline: FadeTimeline
  /** Defaults to performance.now(). */
  now?: number
}

// Code blocks are left whole; inline code fades in as one unit, pill and all.
const SKIPPED = new Set(['pre'])
const isInlineCode = (node: HastNode): node is HastElement => node.type === 'element' && (node as HastElement).tagName === 'code'

/** Schedules the fade starts of words new in this render. */
export function scheduleNewWords(timeline: FadeTimeline, total: number, now: number): void {
  const { starts } = timeline
  const fresh = total - starts.length
  if (fresh <= 0) return
  const { recent } = timeline
  while (recent.length && now - recent[0].at >= WORD_FADE_MS) recent.shift()
  const crowded = recent.reduce((total, group) => total + group.words, fresh) > MAX_FADING_WORDS
  if (crowded || now < timeline.instantUntil) {
    // Replayed text, or a burst: already finished fading, as if it had always been there.
    for (let index = 0; index < fresh; index++) starts.push(now - 2 * WORD_FADE_MS)
    timeline.lastArrival = now
    return
  }
  recent.push({ at: now, words: fresh })
  const interval = timeline.lastArrival === null ? fresh * WORD_STAGGER_MS : now - timeline.lastArrival
  const gap = Math.min(interval / fresh, MAX_WORD_GAP_MS, CHUNK_SPREAD_MS / fresh)
  // Continue after words still waiting to start, so the order and cadence hold.
  const last = starts.at(-1) ?? timeline.after
  let start = Math.max(now, last === undefined ? now : last + gap)
  for (let index = 0; index < fresh; index++, start += gap) starts.push(start)
  timeline.lastArrival = now
}

/**
 * A rehype plugin: words still fading are wrapped in a span that carries the
 * word's scheduled fade start (`data-fade-start`, in performance.now() time).
 * startWordFade() animates each span from that start, so a re-render never
 * changes a running fade. Code is left whole.
 *
 * Within one parent, either every word is wrapped or none is. React keys
 * these spans by position ("span-0", "span-1", ...), so unwrapping a finished
 * word in front of newer ones would shift the keys and hand a new word
 * another word's span. Wrapped
 * words are only ever appended; a parent goes back to plain text once all
 * of its words have finished fading.
 */
export function rehypeWordFade(clock: WordFadeClock) {
  return () => (tree: HastNode) => {
    const now = clock.now ?? performance.now()
    const { starts } = clock.timeline
    scheduleNewWords(clock.timeline, countWords(tree), now)
    let index = 0
    const visit = (node: HastNode) => {
      if (!('children' in node) || !node.children) return
      if (node.type === 'element' && SKIPPED.has((node as HastElement).tagName)) {
        index += countWords(node)
        return
      }
      // First pass: is any of this parent's own text still fading?
      let probe = index
      let fading = false
      for (const child of node.children) {
        if (isInlineCode(child)) {
          if (countWords(child) && now - starts[probe++] < WORD_FADE_MS) fading = true
          continue
        }
        if (child.type !== 'text') { probe += countWords(child); continue }
        for (const word of (child as HastText).value.split(/\s+/)) {
          if (word && now - starts[probe++] < WORD_FADE_MS) fading = true
        }
      }
      const children: HastNode[] = []
      for (const child of node.children) {
        if (isInlineCode(child)) {
          if (!countWords(child)) { children.push(child); continue }
          const start = starts[index++]
          children.push(fading ? fadingSpan(start, [child]) : child)
          continue
        }
        if (child.type !== 'text') {
          visit(child)
          children.push(child)
          continue
        }
        if (!fading) {
          index += countWords(child)
          children.push(child)
          continue
        }
        let space = ''
        let group: { start: number; text: HastText } | null = null
        for (const part of (child as HastText).value.split(/(\s+)/)) {
          if (!part) continue
          if (/^\s+$/.test(part)) { space += part; continue }
          const start = starts[index++]
          if (group && start - group.start < FADE_GROUP_MS) group.text.value += space + part
          else {
            if (space) children.push({ type: 'text', value: space })
            group = { start, text: { type: 'text', value: part } }
            children.push(fadingSpan(start, [group.text]))
          }
          space = ''
        }
        if (space) children.push({ type: 'text', value: space })
      }
      node.children = children
    }
    visit(tree)
  }
}

const FADE_EASING = 'cubic-bezier(0.4, 0, 0.2, 1)'
const fadeStarts = new WeakMap<Element, string>()

/**
 * Fades a word span in from its `data-fade-start`. The animation is pinned to
 * the document timeline, whose clock is performance.now(), so it runs on its
 * own: renders that keep the span leave it alone, and a span React recreates
 * picks up at the same point. Before its start the word stays transparent.
 * Call it on every rendered span; it only acts when the start is new.
 */
export function startWordFade(element: HTMLElement): void {
  const value = element.dataset.fadeStart
  if (!value || fadeStarts.get(element) === value || typeof element.animate !== 'function') return
  if (fadeStarts.has(element)) for (const running of element.getAnimations?.() ?? []) running.cancel()
  fadeStarts.set(element, value)
  const animation = element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: WORD_FADE_MS, easing: FADE_EASING, fill: 'backwards' })
  animation.startTime = Number(value)
}

function fadingSpan(start: number, children: HastNode[]): HastElement {
  return { type: 'element', tagName: 'span', properties: { className: ['stream-word'], dataFadeStart: start.toFixed(1) }, children }
}

/** Words for the fade schedule: inline code counts as one, whatever it holds. */
function countWords(node: HastNode): number {
  if (isInlineCode(node)) return textOf(node).trim() ? 1 : 0
  if (node.type === 'text') return (node as HastText).value.split(/\s+/).filter(Boolean).length
  return 'children' in node && node.children ? node.children.reduce((total, child) => total + countWords(child), 0) : 0
}

function textOf(node: HastNode): string {
  if (node.type === 'text') return (node as HastText).value
  return 'children' in node && node.children ? node.children.map(textOf).join('') : ''
}
