// Serve with `bun run dev`, then open /tests/promptRail.browser.html (and with the window at other heights).
// The ruler of prompts beside a chat: both numbers sit as far from it, it stays where it was scrolled
// after the mouse leaves, and an arrow marks the number the chat is behind.
import { createRef } from 'react'
import { createRoot } from 'react-dom/client'
import { PromptRail } from '../src/components/chat/PromptRail'
import type { ChatMessage } from '../src/hooks/useChat'
import '../src/index.css'

const messages = Array.from({ length: 90 }, (_, index) => ({ id: `m${index}`, role: 'user', historyStartIndex: index, blocks: [{ type: 'text', content: `Prompt ${index}` }] })) as unknown as ChatMessage[]
const viewport = createRef<HTMLDivElement>()
createRoot(document.getElementById('root')!).render(<div className="@container relative flex h-[633px] w-[1100px] bg-[var(--color-surface-page)]">
  <div ref={viewport} className="h-full w-full overflow-y-auto pl-40">{messages.map(message => <p key={message.id} data-message-id={message.id} className="h-72">{message.id}</p>)}</div>
  <PromptRail chatName="test" synced latest={messages} messages={messages} viewportRef={viewport} />
</div>)

const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const rail = () => document.querySelector<HTMLElement>('nav[aria-label="Prompts in this session"]')!
const ticks = () => rail().querySelector<HTMLElement>('.overflow-y-auto')!
const number = (side: 'earlier' | 'later') => rail().querySelector<HTMLElement>(`button[aria-label*=" ${side} prompts"]`)
/** From a number to the tick nearest to it. */
const gap = (side: 'earlier' | 'later') => {
  const box = ticks().getBoundingClientRect(), text = number(side)!.getBoundingClientRect()
  const inside = [...ticks().querySelectorAll<HTMLElement>('[data-prompt-tick] > span')].map(item => item.getBoundingClientRect()).filter(item => item.top >= box.top && item.bottom <= box.bottom)
  return side === 'earlier' ? inside[0].top - text.bottom : text.top - inside.at(-1)!.bottom
}
const count = (side: 'earlier' | 'later') => Number(/\d+/.exec(number(side)?.textContent ?? '0')![0])
async function run() {
  await pause(700)
  viewport.current!.scrollTop = 40 * 288
  await pause(500)
  for (const top of [200, 203, 337, 412]) {
    ticks().scrollTop = top
    await pause(250)
    assert(Math.abs(gap('earlier') - gap('later')) < 0.6, `as far from both numbers at ${top}: ${gap('earlier')} and ${gap('later')}`)
    const fit = ticks().clientHeight / 10
    assert(Number.isInteger(fit) && count('earlier') + count('later') + fit === 90, `every prompt counted: ${count('earlier')} + ${fit} + ${count('later')}`)
  }
  ticks().scrollTop = 0
  await pause(300)
  assert(number('later')!.querySelector('[data-here]') && !number('earlier'), 'the chat is further down: marked there')
  ticks().scrollTop = 900
  await pause(300)
  assert(number('earlier')!.querySelector('[data-here]') && !number('later'), 'and further up')
  // The mouse comes and goes: it stays.
  const kept = ticks().scrollTop
  const tick = ticks().querySelectorAll('[data-prompt-tick]')[80]
  tick.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
  await pause(100)
  assert(rail().querySelector('[data-prompt-preview]'), 'a preview while on it')
  tick.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }))
  await pause(400)
  assert(!rail().querySelector('[data-prompt-preview]') && ticks().scrollTop === kept, `it stays where it was scrolled: ${kept} to ${ticks().scrollTop}`)
  if (location.search === '?look') return
  // The chat moves: the ruler goes with it.
  viewport.current!.scrollTop = 10 * 288
  await pause(500)
  assert(ticks().scrollTop <= 100 && !rail().querySelector('[data-here]'), `it follows the chat again: ${ticks().scrollTop}`)
  document.getElementById('results')!.textContent = 'PASS: even spacing, keeps its scroll, marks where the chat is'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
