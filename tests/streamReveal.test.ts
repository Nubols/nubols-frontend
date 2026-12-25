import { expect, test } from 'bun:test'
import { CHUNK_SPREAD_MS, continueFadeTimeline, createFadeTimeline, MAX_FADING_WORDS, MAX_WORD_GAP_MS, rehypeWordFade, scheduleNewWords, startWordFade, WORD_FADE_MS, WORD_STAGGER_MS } from '../src/lib/streamReveal'

test('the first chunk starts at once, a few ms apart', () => {
  const timeline = createFadeTimeline()
  scheduleNewWords(timeline, 3, 1000)
  expect(timeline.starts).toEqual([1000, 1000 + WORD_STAGGER_MS, 1000 + 2 * WORD_STAGGER_MS])
  scheduleNewWords(timeline, 3, 1100)
  expect(timeline.starts).toHaveLength(3)
})

test('bursts of words are spread evenly over the time between chunks', () => {
  const timeline = createFadeTimeline()
  scheduleNewWords(timeline, 2, 0)
  // Two words every 70 ms: one word every 35 ms instead of pairs then pauses.
  for (let chunk = 1; chunk <= 4; chunk++) scheduleNewWords(timeline, 2 + chunk * 2, chunk * 70)
  const gaps = timeline.starts.slice(3).map((start, index) => start - timeline.starts[index + 2])
  expect(gaps.every(gap => Math.abs(gap - 35) < 0.001)).toBe(true)
})

test('a large chunk sweeps in within the cap, and a pause does not slow the next words', () => {
  const timeline = createFadeTimeline()
  scheduleNewWords(timeline, 1, 0)
  scheduleNewWords(timeline, 201, 400)
  expect(timeline.starts[1]).toBe(400)
  expect(timeline.starts[200]).toBeLessThan(400 + CHUNK_SPREAD_MS)
  scheduleNewWords(timeline, 203, 5000)
  expect(timeline.starts[202] - timeline.starts[201]).toBe(MAX_WORD_GAP_MS)
})

test('recent words fade from their start, code stays whole', () => {
  const tree = { type: 'root', children: [
    { type: 'element', tagName: 'p', children: [{ type: 'text', value: 'old new' }] },
    { type: 'element', tagName: 'pre', children: [{ type: 'text', value: 'a b' }] },
  ] }
  const timeline = { starts: [0], lastArrival: 0, instantUntil: 0, recent: [] }
  rehypeWordFade({ timeline, now: 100 })()(tree as never)
  const paragraph = tree.children[0].children as { type: string; value?: string; properties?: { dataFadeStart: string } }[]
  // "old" started 100 ms ago: still fading. Each span carries its fixed start,
  // which stays the same on every render.
  expect(paragraph[0].properties?.dataFadeStart).toBe('0.0')
  expect(paragraph[2].properties?.dataFadeStart).toBe('100.0')
  expect(tree.children[1].children).toEqual([{ type: 'text', value: 'a b' }])
  // A finished word next to a fading one keeps its span (at the end of its
  // fade), so the spans' positional React keys never shift onto new words.
  const mixed = { type: 'root', children: [{ type: 'text', value: 'old new' }] }
  rehypeWordFade({ timeline: { starts: [0, 1000], lastArrival: 1000 }, now: 1000 })()(mixed as never)
  const spans = (mixed.children as { tagName?: string; properties?: { dataFadeStart: string } }[]).filter(child => child.tagName === 'span')
  expect(spans.map(span => span.properties?.dataFadeStart)).toEqual(['0.0', '1000.0'])
  // Once every fade is over the words are plain text again.
  const later = { type: 'root', children: [{ type: 'text', value: 'old new' }] }
  rehypeWordFade({ timeline, now: 100 + CHUNK_SPREAD_MS + WORD_FADE_MS })()(later as never)
  expect(later.children).toEqual([{ type: 'text', value: 'old new' }])
})

test('a word fade is pinned to its start and is not restarted by re-renders', () => {
  const calls: { startTime: number | null }[] = []
  const element = {
    dataset: { fadeStart: '250.0' } as Record<string, string>,
    getAnimations: () => [],
    animate: (_frames: unknown, options: { duration: number; fill: string }) => {
      expect(options).toMatchObject({ duration: WORD_FADE_MS, fill: 'backwards' })
      const animation = { startTime: null as number | null }
      calls.push(animation)
      return animation
    },
  } as unknown as HTMLElement
  startWordFade(element)
  startWordFade(element)
  expect(calls).toHaveLength(1)
  expect(calls[0].startTime).toBe(250)
  // A span React reuses for a different start gets that word's fade instead.
  element.dataset.fadeStart = '900.0'
  startWordFade(element)
  expect(calls.map(call => call.startTime)).toEqual([250, 900])
})

test('inline code fades in as one unit; code blocks stay whole', () => {
  const code = (value: string) => ({ type: 'element', tagName: 'code', children: [{ type: 'text', value }] })
  const tree = { type: 'root', children: [
    { type: 'element', tagName: 'p', children: [{ type: 'text', value: 'running the ' }, code('claude-sonnet-5-5 model'), { type: 'text', value: ' now' }] },
    { type: 'element', tagName: 'pre', children: [code('a b c')] },
  ] }
  const timeline = createFadeTimeline()
  rehypeWordFade({ timeline, now: 0 })()(tree as never)
  // "running", "the", the inline code (one slot), "now", the code block (one slot).
  expect(timeline.starts).toHaveLength(5)
  const paragraph = tree.children[0].children as { tagName?: string; children?: { tagName?: string }[] }[]
  const wrapped = paragraph.filter(child => child.tagName === 'span')
  expect(wrapped).toHaveLength(3) // "running the" start together
  expect(wrapped[1].children?.[0].tagName).toBe('code')
  expect(tree.children[1].children).toEqual([code('a b c')])
})

test('text replayed right after a reconnect shows at once; live text after it fades', () => {
  const timeline = createFadeTimeline(1000)
  scheduleNewWords(timeline, 50, 900)
  expect(timeline.starts.every(start => 900 - start >= WORD_FADE_MS)).toBe(true)
  scheduleNewWords(timeline, 52, 1200)
  expect(timeline.starts.slice(50).every(start => start >= 1200)).toBe(true)
  // Replayed words are plain text, never wrapped in fading spans.
  const tree = { type: 'root', children: [{ type: 'text', value: 'already written words' }] }
  rehypeWordFade({ timeline: createFadeTimeline(5000), now: 100 })()(tree as never)
  expect(tree.children).toEqual([{ type: 'text', value: 'already written words' }])
})

test('a burst shows at once past the limit, across the pieces of an answer', () => {
  const first = createFadeTimeline()
  scheduleNewWords(first, MAX_FADING_WORDS - 10, 1000)
  const second = continueFadeTimeline(first)
  scheduleNewWords(second, 50, 1000)
  expect(second.starts.every(start => 1000 - start >= WORD_FADE_MS)).toBe(true)
  // Once the burst has faded in, new words fade again.
  scheduleNewWords(second, 53, 1000 + WORD_FADE_MS)
  expect(second.starts.slice(50).every(start => start >= 1000 + WORD_FADE_MS)).toBe(true)
})
