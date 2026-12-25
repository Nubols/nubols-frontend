// A chat that opens inside one long answer, and what floats over the composer.
// Open /tests/chatEdges.browser.html
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ChatPanel } from '../src/components/layout/ChatPanel'
import { useChat } from '../src/hooks/useChat'
import { configureRuntimeTransport, type Message } from '../src/lib/api'
import '../src/index.css'

const noop = () => {}
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
const TURNS = 120
const history: Message[] = []
const add = (role: 'user' | 'assistant', content: string) => {
  const at = history.length
  history.push({ role, content, history_start_index: at, history_end_index: at, created_at_ms: 1000 + at, ...(role === 'assistant' && { completed_at_ms: 1001 + at }) })
}
for (let i = 0; i < TURNS; i++) { add('user', `Q${i};`); add('assistant', `Answer to ${i}.`) }
// The last turn is far longer than the screen.
for (let i = 0; i < 60; i++) add('assistant', `Step ${i}. ${'It takes a few lines of the chat to say it. '.repeat(12)}`)

configureRuntimeTransport({
  request: async path => {
    const url = new URL(path, 'http://x')
    if (url.pathname === '/commands') return Response.json({ commands: Array.from({ length: 14 }, (_, i) => ({ name: `command${i}`, description: `What command ${i} does` })) })
    if (url.pathname !== '/chat/long') return Response.json([])
    await wait(25)
    if (url.searchParams.get('view') === 'outline')
      return Response.json({ outline: history.flatMap((row, index) => row.role === 'user' ? [{ index, prompt: row.content, reply: '' }] : []) })
    const before = Math.min(history.length, Number(url.searchParams.get('before') ?? history.length))
    let start = Math.max(0, before - Number(url.searchParams.get('limit') ?? 1000))
    while (start > 0 && history[start].role !== 'user') start--
    start = Math.max(start, Number(url.searchParams.get('after') ?? 0))
    return Response.json({ messages: history.slice(start, before).map(row => ({ ...row, history_revision: 'r' })), has_more: start > 0, first_index: start, history_revision: 'r' })
  },
  reconnectingStream: () => ({ cancel() {} }),
  stream: (_path, options) => { queueMicrotask(() => options.onCompleteStatus?.(204)); return { cancel() {} } },
} as never)

export function App() {
  const [name] = useState('long')
  const state = useChat(name)
  return <div className="flex h-screen w-full"><ChatPanel chatName={name} messages={state.messages} rows={state.rows} older={state.older} loading={state.loading}
    streaming={state.streaming} busy={state.busy} connection="online" pendingInput={null} session={null} agents={[]} pendingAgent={null}
    onSend={noop} onAbort={noop} onRespond={noop} onSwitchAgent={noop} /></div>
}
createRoot(document.getElementById('root')!).render(<App />)

const failures: string[] = []
const check = (ok: unknown, what: string) => { if (!ok) failures.push(what) }
const view = () => document.querySelector<HTMLElement>('[data-scroll-viewport]')!
const type = (text: string) => {
  const field = document.querySelector('textarea')!
  field.focus()
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, text)
  field.setSelectionRange(text.length, text.length)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

async function run() {
  // The number is at the end with more lines from the first frame, and never at the other.
  let wrong = 0, right = 0
  const end = performance.now() + 1500
  while (performance.now() < end) {
    if (document.querySelector('[aria-label$=" later prompts"]')) wrong++
    if (document.querySelector('[aria-label$=" earlier prompts"]')) right++
    await frame()
  }
  check(wrong === 0, `the number showed at the wrong end for ${wrong} frames`)
  check(right > 0, 'the number shows above')
  check(document.querySelector(`[aria-label="Go to: Q${TURNS - 1};"]`)?.ariaCurrent, 'the prompt of the answer on screen is lit')

  // The arrow stays over the command list, and comes back down after it.
  view().dispatchEvent(new WheelEvent('wheel', { deltaY: -500 }))
  view().scrollTop -= 1500
  await wait(700)
  const arrow = () => document.querySelector('[aria-label^="Scroll to the latest message"]')!.getBoundingClientRect()
  const low = arrow().bottom
  type('/'); await wait(800)
  const list = document.querySelector<HTMLElement>('[role=listbox]')!
  const box = list.getBoundingClientRect()
  check(arrow().bottom <= box.top, `the arrow is over the list (${arrow().bottom}, list ${box.top})`)
  // A highlighted command has the same room on both sides, scrollbar included.
  const row = list.querySelector('[role=option]')!.getBoundingClientRect()
  const left = row.left - box.left, rightGap = box.right - row.right
  check(list.scrollHeight > list.clientHeight && left > 0 && Math.abs(left - rightGap) <= 1, `the highlight is even (${left}, ${rightGap})`)
  type('/command13'); await wait(700)
  const short = document.querySelector('[role=listbox]')!.getBoundingClientRect()
  check(short.height < box.height && arrow().bottom <= short.top && short.top - arrow().bottom < 30, `and follows its height (${arrow().bottom}, list ${short.top})`)
  type(''); await wait(800)
  check(Math.abs(arrow().bottom - low) <= 1, `then goes back (${arrow().bottom}, was ${low})`)
  if (failures.length) throw new Error(failures.join('; '))
  if (location.search === '?list') { view().scrollTop -= 10; type('/'); await wait(700); document.querySelectorAll('[role=option]')[3].dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); await wait(100) }
  return 'PASS: +N only at the end with more, arrow over the command list, even highlight'
}
const result = document.getElementById('results')!
run().then(text => { result.textContent = text }, error => { result.textContent = `FAIL: ${error.message}` })
