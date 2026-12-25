import { createRoot } from 'react-dom/client'
import { ChatPanel } from '../src/components/layout/ChatPanel'
import type { ChatMessage } from '../src/hooks/useChat'
import '../src/index.css'

// Opening a long chat draws its end at once and the rest after it, without moving what is on screen.
const noop = () => {}
const reply = 'A paragraph long enough to take a few lines of the chat, with `code` and **bold** text in it. '.repeat(6)
const messages = Array.from({ length: 60 }, (_, i): ChatMessage[] => [
  { id: `u${i}`, role: 'user', blocks: [{ type: 'text', content: `Question ${i}` }], historyStartIndex: i * 2 },
  { id: `a${i}`, role: 'assistant', blocks: [{ type: 'text', content: `${reply}\n\n${reply}` }], historyStartIndex: i * 2 + 1 }]).flat()
const root = createRoot(document.getElementById('root')!)
const show = (name: string | null) => root.render(<div className="flex h-screen w-full"><ChatPanel chatName={name} messages={name ? messages : []} loading={false}
  streaming={false} connection="online" pendingInput={null} session={null} agents={[]} pendingAgent={null} onSend={noop} onAbort={noop} onRespond={noop} onSwitchAgent={noop} /></div>)

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
const rows = () => document.querySelectorAll('[data-message-id]').length
const row = (id: string) => document.querySelector(`[data-message-id="${id}"]`)
const view = () => document.querySelector('[data-scroll-viewport]')!
const assert = (ok: unknown, what: string) => { if (!ok) throw new Error(what) }

async function run() {
  show(null); await wait(700)
  show('long'); await frame(); await frame()
  const first = rows()
  assert(first >= 4 && first < 30, `only the end is drawn first (${first} rows)`)
  assert(row(`u${60 - first / 2 | 0}`) || row('a59'), 'the end is there')
  assert(view().scrollHeight > view().clientHeight, 'and fills the view')
  await wait(520)
  // Where it is laid out: its entrance still moves it a little.
  const top = () => (row('a59') as HTMLElement).offsetTop - view().scrollTop
  let low = Infinity, high = -Infinity
  const began = performance.now()
  while (rows() < 120 && performance.now() - began < 8000) { await frame(); low = Math.min(low, top()); high = Math.max(high, top()) }
  assert(rows() === 120, `every message is drawn in the end (${rows()})`)
  await wait(300); low = Math.min(low, top()); high = Math.max(high, top())
  assert(high - low <= 1, `the end stays in place while the rest fills in (${low} to ${high})`)

  // What grows between the list's own scroll and the browser reporting it is not the user scrolling up.
  const gap = () => Math.round(view().scrollHeight - view().clientHeight - view().scrollTop)
  const grow = row('a59')!.appendChild(document.createElement('div'))
  grow.style.height = '200px'
  view().dispatchEvent(new Event('scroll'))
  await wait(1500)
  assert(gap() <= 1, `it follows late growth to its end (${gap()} away)`)
  // Rows replaced by the saved ones: shorter for a moment, then longer.
  grow.style.height = '0px'; void view().scrollHeight; view().scrollTop = 1e6
  grow.style.height = '320px'
  view().dispatchEvent(new Event('scroll'))
  await wait(1500)
  assert(gap() <= 1, `and rows replaced by taller ones (${gap()} away)`)
  // Moved without the wheel or a key, as Find in page does: it stays there.
  view().scrollTop -= 700
  await wait(600)
  const away = gap()
  grow.style.height = '360px'; await wait(600)
  assert(away > 600 && gap() > 600, `moving the view up stops following (${away}, ${gap()})`)
  grow.remove()

  show(null); await wait(300)
  show('other'); await frame(); await frame()
  assert(!row('u3'), 'a chat opened again also starts with its end')
  document.querySelector<HTMLElement>('[aria-label="Go to: Question 3"]')!.click()
  await wait(1500)
  const at = row('u3')!.getBoundingClientRect().top
  assert(at > 0 && at < 300, `a prompt not drawn yet can be gone to (${at})`)

  show(null); await wait(300)
  show('third'); await frame(); await frame()
  view().dispatchEvent(new WheelEvent('wheel', { deltaY: -500 })); view().scrollTop = 0
  await wait(150)
  assert(rows() === 120, 'scrolling up right away draws the rest')
  // A swipe right after opening, on a phone: the rest is not drawn until the
  // swipe has ended, and the top says so meanwhile.
  show(null); await wait(300)
  show('fourth'); await frame(); await frame()
  const touch = (name: string) => view().dispatchEvent(new Event(name, { bubbles: true }))
  touch('touchstart')
  const speed = view().scrollTop / 15
  let place = view().scrollTop
  for (let i = 0; i < 50; i++) {
    if (i === 5) touch('touchend')
    place = Math.max(0, place - speed)
    view().scrollTop = place; view().dispatchEvent(new Event('scroll'))
    await frame()
  }
  const line = document.querySelector('[data-page-loading]')
  assert(rows() < 120, 'nothing is added during the swipe')
  assert(line?.textContent === 'Loading earlier messages…' && line.getBoundingClientRect().bottom > 0, `the top says more is coming (${line?.textContent})`)
  const reading = document.querySelector<HTMLElement>('[data-message-id]')!
  const before = reading.getBoundingClientRect().top
  await wait(600)
  assert(rows() === 120 && !document.querySelector('[data-page-loading]'), `then the rest is there (${rows()})`)
  assert(Math.abs(reading.getBoundingClientRect().top - before) <= 1, `in place (${reading.getBoundingClientRect().top - before})`)
  return `PASS: ${first} of 120 rows first, then all, in place; prompts and scrolling reach the rest`
}
run().then(text => { document.getElementById('results')!.textContent = text }, error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
