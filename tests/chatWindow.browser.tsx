// A long chat keeps only the pages around the reader. Open /tests/chatWindow.browser.html
// (?old: a runtime before 0.4, which ignores `after`).
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ChatPanel } from '../src/components/layout/ChatPanel'
import { useChat } from '../src/hooks/useChat'
import { configureRuntimeTransport, type Message } from '../src/lib/api'
import '../src/index.css'

const old = location.search === '?old'
const noop = () => {}
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
const TURNS = 300
const history: Message[] = []
const add = (text: string, long = 1) => {
  const at = history.length
  history.push({ role: 'user', content: text, history_start_index: at, history_end_index: at, created_at_ms: 1000 + at },
    { role: 'assistant', content: `Answer to ${text}. ${'It takes a few lines of the chat to say it. '.repeat(4 + (at % 7) * 5 * long)}`, history_start_index: at + 1, history_end_index: at + 1, created_at_ms: 1001 + at, completed_at_ms: 1002 + at })
}
for (let i = 0; i < TURNS; i++) add(`Q${i};`)

let served = 0
let broken = false
let emit: (event: unknown) => void = noop
let emitTurn: (event: unknown) => void = noop
configureRuntimeTransport({
  request: async path => {
    const url = new URL(path, 'http://x')
    if (url.pathname !== '/chat/long') return Response.json([])
    await wait(25)
    if (broken) throw new Error('offline')
    if (url.searchParams.get('view') === 'outline')
      return Response.json({ outline: history.flatMap((row, index) => row.role === 'user' ? [{ index, prompt: row.content, reply: history[index + 1]?.content?.slice(0, 600) ?? '' }] : []) })
    const number = (name: string, or: number) => url.searchParams.has(name) ? Number(url.searchParams.get(name)) : or
    const before = Math.min(history.length, number('before', history.length)), after = old ? 0 : number('after', 0)
    let start = Math.max(0, before - number('limit', 1000))
    while (start > 0 && history[start].role !== 'user') start--
    start = Math.max(start, after)
    const revision = `r${history.length}`
    const messages = history.slice(start, before).map(row => ({ ...row, history_revision: revision }))
    served += messages.length
    return Response.json({ messages, has_more: start > 0, first_index: start, history_revision: revision })
  },
  reconnectingStream: () => ({ cancel() {} }),
  stream: (path, options) => {
    if (path.endsWith('/events')) emit = options.onEvent as typeof emit
    else if (options.method === 'POST' || options.body) emitTurn = options.onEvent as typeof emitTurn
    else queueMicrotask(() => options.onCompleteStatus?.(204))
    return { cancel() {} }
  },
} as never)

let chat: ReturnType<typeof useChat>
export function App() {
  const [name] = useState('long')
  const state = useChat(name)
  useEffect(() => { chat = state })
  return <div className="flex h-screen w-full"><ChatPanel chatName={name} messages={state.messages} rows={state.rows} older={state.older} loading={state.loading}
    streaming={state.streaming} busy={state.busy} connection="online" pendingInput={null} session={null} agents={[]} pendingAgent={null}
    onSend={noop} onAbort={noop} onRespond={noop} onSwitchAgent={noop} /></div>
}
createRoot(document.getElementById('root')!).render(<App />)

const assert = (ok: unknown, what: string) => { if (!ok) throw new Error(what) }
const view = () => document.querySelector<HTMLElement>('[data-scroll-viewport]')!
const rows = () => [...view().querySelectorAll<HTMLElement>('[data-message-id]')]
const number = (row: HTMLElement) => { const text = row.textContent ?? ''; return text.includes('Answer to') ? undefined : Number(/Q(\d+);/.exec(text)?.[1] ?? NaN) }
/** The prompts on the list, by number. */
const prompts = () => rows().flatMap(row => number(row) ?? [])
const inOrder = (list: number[]) => list.every((value, i) => i === 0 || value === list[i - 1] + 1)
const gap = () => Math.round(view().scrollHeight - view().clientHeight - view().scrollTop)
const ticks = () => [...document.querySelectorAll<HTMLElement>('[data-prompt-tick]')]
const tick = (n: number) => document.querySelector<HTMLElement>(`[aria-label="Go to: Q${n};"]`)!
const label = (side: string) => Number(document.querySelector(`[aria-label$=" ${side} prompts"]`)?.textContent?.slice(1) ?? 0)
const width = (element: HTMLElement) => element.firstElementChild!.getBoundingClientRect().width
const topRow = () => rows().find(row => row.getBoundingClientRect().bottom > 40)!
let most = 0

/** Scrolls like a wheel until `done`; what is on screen may only move by what was scrolled. */
async function travel(step: number, done: () => boolean) {
  const seen = new Set<number>()
  let worst = 0
  for (let i = 0; i < 6000 && !done(); i++) {
    view().dispatchEvent(new WheelEvent('wheel', { deltaY: step }))
    const row = topRow(), before = row.getBoundingClientRect().top, from = view().scrollTop
    view().scrollTop += step
    const moved = view().scrollTop - from
    await frame(); await frame()
    if (row.isConnected) worst = Math.max(worst, Math.abs(row.getBoundingClientRect().top - before + moved))
    const list = prompts()
    assert(inOrder(list), `the prompts follow each other (${list.join(' ')})`)
    for (const n of list) seen.add(n)
    most = Math.max(most, rows().length)
    // A pause now and then, as a reader makes: what is far above goes.
    if (i % 40 === 39) await wait(380)
  }
  assert(done(), 'the end was reached')
  return { worst, seen }
}

async function run() {
  await wait(1500)
  assert(gap() <= 1 && prompts().at(-1) === TURNS - 1, `opens at its end (${gap()}, ${prompts().slice(-3)}, ${rows().at(-2)?.textContent?.slice(0, 60)})`)
  const opened = rows().length
  assert(opened <= 40, `with its latest page (${opened})`)

  // The ticks: every prompt, the lit ones in view, longer ones at an edge with more.
  assert(ticks().length === TURNS, `a tick per prompt (${ticks().length})`)
  assert(label('earlier') > 150 && label('later') === 0, `+${label('earlier')} above`)
  const edge = label('earlier')
  assert([0, 1, 2, 3].map(i => Math.round(width(ticks()[edge + i]))).join() === '24,17,12,8', `the ticks at the edge are longer (${[0, 1, 2, 3].map(i => width(ticks()[edge + i]))})`)
  const box = ticks()[0].parentElement!.getBoundingClientRect()
  const shownTicks = ticks().filter(item => { const at = item.getBoundingClientRect(); const middle = (at.top + at.bottom) / 2; return middle >= box.top && middle <= box.bottom })
  assert(shownTicks.length + edge === TURNS, `the number is right (${shownTicks.length} + ${edge})`)
  document.querySelector<HTMLElement>('[aria-label$=" earlier prompts"]')!.click()
  await wait(700)
  assert(label('earlier') < edge && label('later') > 0, `the number goes further up (${label('earlier')}, ${label('later')})`)

  // To the first prompt: only its page is read.
  served = 0
  tick(0).click()
  await wait(500)
  const first = rows()[0]
  assert(prompts()[0] === 0 && inOrder(prompts()), `the first prompt is there (${prompts().slice(0, 3)})`)
  assert(Math.abs(first.getBoundingClientRect().top - view().getBoundingClientRect().top - 32) < 40, `at the top (${first.getBoundingClientRect().top})`)
  assert(served <= 90 && rows().length <= 90, `without the chat in between (${served} read, ${rows().length} rows)`)
  assert(!!document.querySelector('[aria-label^="Scroll to the latest message"]'), 'the button to the end shows')
  await wait(400)
  assert(label('earlier') === 0 && tick(0).ariaCurrent, 'the ticks follow')

  // To the middle: older and newer pages join on both sides, in place.
  tick(150).click(); await wait(120)
  const middle = () => rows().find(row => number(row) === 150)!
  const at = middle().getBoundingClientRect().top
  await wait(700)
  assert(prompts()[0] < 150 && inOrder(prompts()), 'the page above it came too')
  assert(Math.abs(middle().getBoundingClientRect().top - at) <= 1, `without moving it (${middle().getBoundingClientRect().top - at})`)

  // A reply that comes and is saved meanwhile leaves the reader where it was.
  const still = topRow(), place = still.getBoundingClientRect().top
  emit({ type: 'turn_start' }); emit({ type: 'content', text: 'Working on it' })
  await wait(300)
  add('Q300;'); emit({ type: 'done' }); emit({ type: 'turn_end' })
  await wait(1200)
  assert(still.isConnected && Math.abs(still.getBoundingClientRect().top - place) <= 1, 'a reply elsewhere does not move the reader')

  // Down to the end, then up again, one page after another.
  const down = await travel(500, () => !chat.older.away && gap() <= 1)
  assert(down.worst <= 2, `nothing jumps on the way down (${down.worst})`)
  assert([...Array(TURNS - 151).keys()].every(i => down.seen.has(151 + i)), 'and every prompt was passed')
  await wait(900)
  const rest = rows().length
  const up = await travel(-500, () => view().scrollTop === 0 && !chat.older.hasMore)
  assert(up.worst <= 2, `nor on the way up (${up.worst})`)
  assert(up.seen.has(0) && up.seen.size >= TURNS, `every prompt again (${up.seen.size})`)
  assert(chat.messages.length <= 80, `the latest messages stay few (${chat.messages.length})`)

  // A swipe on a phone glides on after the finger is lifted, and an iPhone
  // ignores where the page puts the view meanwhile.
  document.querySelector<HTMLElement>('[aria-label^="Scroll to the latest message"]')!.click()
  await wait(500)
  tick(200).click(); await wait(900)
  for (let swipe = 0; swipe < 3; swipe++) {
    served = 0
    const touch = (name: string) => view().dispatchEvent(new Event(name, { bubbles: true }))
    touch('touchstart')
    let at = view().scrollTop
    const speed = at / 22
    for (let i = 0; i < 40; i++) {
      if (i === 6) touch('touchend')
      at = Math.max(0, at - speed)
      view().scrollTop = at
      view().dispatchEvent(new Event('scroll'))
      await frame()
    }
    const row = topRow(), top = row.getBoundingClientRect().top
    await wait(700)
    assert(row.isConnected && Math.abs(row.getBoundingClientRect().top - top) <= 1, `a swipe to the top keeps its place (${row.getBoundingClientRect().top - top})`)
    assert(view().scrollTop > 600 && served <= 45, `and loads one page (${served} read, ${Math.round(view().scrollTop)}px above)`)
    assert(inOrder(prompts()), 'in order')
  }
  view().dispatchEvent(new WheelEvent('wheel', { deltaY: -1 }))

  // The button goes straight back.
  served = 0
  document.querySelector<HTMLElement>('[aria-label^="Scroll to the latest message"]')!.click()
  await wait(300)
  assert(gap() <= 1 && inOrder(prompts()) && served === 0, `straight to the end (${gap()}, ${served} read)`)

  // Without a connection it waits instead of asking all the time, and goes on after.
  broken = true
  tick(20).click(); await wait(300)
  assert(gap() <= 1 || rows().length > 0, 'the chat stays when a page cannot be read')
  broken = false; await wait(1700)
  tick(20).click(); await wait(500)
  assert(prompts().includes(20), 'and the prompt opens once it can')

  // Sending from up there shows the end again.
  void chat.send('A new question')
  await wait(400)
  assert(gap() <= 1 && rows().some(row => row.textContent?.includes('A new question')), `a message sent from further up shows (${gap()})`)
  emitTurn({ type: 'content', text: 'Fine.' })
  await wait(200)
  return `PASS${old ? ' (older runtime)' : ''}: at most ${most} of ${history.length} rows, ${rest} at the end; jumps read one page; moved at most ${Math.max(down.worst, up.worst).toFixed(1)}px`
}
run().then(text => { document.getElementById('results')!.textContent = text }, error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
