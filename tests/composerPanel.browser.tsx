// The panel above the composer (running terminals, the queue) takes room from
// the end of the chat: a chat at its end moves up with it, whether or not a
// reply is running, after a click in the chat, and behind the command list.
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { ChatPanel } from '../src/components/layout/ChatPanel'
import type { ChatMessage } from '../src/hooks/useChat'
import { configureRuntimeTransport, type TerminalItem } from '../src/lib/api'
import '../src/index.css'

configureRuntimeTransport({
  request: async path => path.startsWith('/commands')
    ? Response.json({ commands: [{ name: 'usage', description: 'Usage' }] }) : Response.json([]),
  reconnectingStream: () => ({ cancel() {} }),
  stream: () => ({ cancel() {} }),
})

const noop = () => {}
const messages = Array.from({ length: 30 }, (_, index): ChatMessage => ({
  id: `m${index}`, role: index % 2 ? 'assistant' : 'user', content: '',
  blocks: [{ type: 'text', content: `Message ${index}` }],
} as unknown as ChatMessage))
const terminal = { name: 'bash-1', command: 'sleep 60', kind: 'command', running: true, started_at_ms: Date.now() } as unknown as TerminalItem

export function App({ terminals, busy }: { terminals: TerminalItem[]; busy: boolean }) {
  return <div className="runtime-main-pane flex h-[600px] w-full">
    <ChatPanel chatName="c" messages={messages} loading={false} streaming={false} busy={busy} terminals={terminals}
      pendingInput={null} session={null} agents={[]} pendingAgent={null} onSend={noop} onAbort={noop} onRespond={noop} onSwitchAgent={noop} />
  </div>
}
const root = createRoot(document.getElementById('root')!)
const show = (state: { terminals: TerminalItem[]; busy: boolean }) => flushSync(() => root.render(<App {...state} />))
show({ terminals: [], busy: false })

const pause = (ms = 500) => new Promise(resolve => setTimeout(resolve, ms))
const viewport = () => document.querySelector<HTMLElement>('[data-scroll-viewport]')!
const distance = () => viewport().scrollHeight - viewport().clientHeight - viewport().scrollTop
const reserve = () => document.querySelector<HTMLElement>('[data-panel-reserve]')!.offsetHeight
const type = (text: string) => {
  const composer = document.querySelector<HTMLTextAreaElement>('textarea')!
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(composer, text)
  composer.setSelectionRange(text.length, text.length)
  composer.dispatchEvent(new Event('input', { bubbles: true }))
}

async function run() {
  const failures: string[] = []
  const check = (ok: boolean, label: string) => { if (!ok) failures.push(`${label} (reserve ${reserve()}, ${Math.round(distance())} px from the end)`) }
  const reset = async () => { type(''); show({ terminals: [], busy: false }); await pause(); viewport().scrollTop = viewport().scrollHeight; await pause(100) }
  await pause(); await reset()

  show({ terminals: [terminal], busy: false }); await pause()
  check(reserve() > 30 && distance() <= 2, 'idle: the chat moves up with the panel')
  await reset()
  check(reserve() === 0 && distance() <= 2, 'closing the panel gives the room back')

  show({ terminals: [terminal], busy: true }); await pause()
  check(reserve() > 30 && distance() <= 2, 'busy: the chat moves up with the panel')
  await reset()

  viewport().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  show({ terminals: [terminal], busy: false }); await pause()
  check(reserve() > 30 && distance() <= 2, 'after a click in the chat it still moves up')
  await reset()

  type('/'); await pause()
  if (!document.querySelector('[role="listbox"]')) failures.push('the command list did not open')
  show({ terminals: [terminal], busy: false }); await pause()
  type(''); await pause()
  check(reserve() > 30 && distance() <= 2, 'the panel gets its room once the command list closes')
  await reset()

  viewport().dispatchEvent(new WheelEvent('wheel', { deltaY: -300, bubbles: true }))
  viewport().scrollTop -= 300; await pause(100)
  const before = viewport().scrollTop
  show({ terminals: [terminal], busy: false }); await pause()
  check(viewport().scrollTop === before, 'a chat scrolled up stays where it is')
  document.getElementById('results')!.textContent = failures.length ? `FAIL: ${failures.join('; ')}` : 'PASS: the composer panel takes room from the end of the chat'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error}` })
