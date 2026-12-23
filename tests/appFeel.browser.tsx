import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ChatPanel } from '../src/components/layout/ChatPanel'
import type { ChatMessage } from '../src/hooks/useChat'
import type { Connection } from '../src/hooks/useConnection'
import '../src/index.css'

const noop = () => {}
const now = Date.now()
const long = 'The composer keeps its height while the draft is measured, so the chat above it never moves. '.repeat(4)
const text = (id: string, role: 'user' | 'assistant', content: string, extra: Partial<ChatMessage> = {}): ChatMessage =>
  ({ id, role, blocks: [{ type: 'text', content }], createdAtMs: now - 60000, ...extra })
const history = Array.from({ length: 14 }, (_, i) => [text(`u${i}`, 'user', `Question ${i}: how does part ${i} work?`), text(`a${i}`, 'assistant', long)]).flat()
const compacting: ChatMessage[] = [...history,
  text('compact', 'user', '/compact', { commandInput: true }),
  { id: 'divider', role: 'event', event: 'compaction', streaming: true, blocks: [{ type: 'compaction', content: 'Compacting context...' }] },
  { id: 'live', role: 'assistant', streaming: true, blocks: [] }]
const terminal = { name: 'bash-130', command: 'make test', description: 'Repeat the full regression', started_at_ms: now - 200000, running: true }

let update: (next: Partial<State>) => void
interface State { messages: ChatMessage[]; terminals: (typeof terminal)[]; busy: boolean; connection: Connection }
export function App() {
  const [state, setState] = useState<State>({ messages: history, terminals: [], busy: false, connection: 'online' })
  update = next => setState(current => ({ ...current, ...next }))
  return <div className="flex h-screen w-full"><ChatPanel chatName="demo" messages={state.messages} loading={false} streaming={state.busy} busy={state.busy}
    connection={state.connection} terminals={state.terminals} pendingInput={null} session={null} agents={[]} pendingAgent={null}
    onSend={noop} onAbort={noop} onRespond={noop} onSwitchAgent={noop} /></div>
}
createRoot(document.getElementById('root')!).render(<App />)

const pause = (ms = 500) => new Promise(resolve => setTimeout(resolve, ms))
const results: string[] = []
const check = (name: string, ok: boolean, detail: unknown = '') => {
  results.push(`${ok ? 'PASS' : 'FAIL'}: ${name}${ok ? '' : ` (${JSON.stringify(detail)})`}`)
}
const type = (area: HTMLTextAreaElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, value)
  area.dispatchEvent(new Event('input', { bubbles: true }))
}
async function run() {
  await pause(900)
  const viewport = document.querySelector<HTMLElement>('[data-scroll-viewport]')!
  const area = document.querySelector('textarea')!
  const gap = () => Math.round(viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop)

  let draft = 'A draft that is long enough to wrap onto a second line. '.repeat(4)
  type(area, draft)
  await pause()
  check('a multi-line draft keeps the chat at its end', gap() <= 1 && area.offsetHeight > 60, [gap(), area.offsetHeight])
  const positions = new Set<number>()
  let watching = true
  const watch = () => { positions.add(viewport.scrollTop); if (watching) requestAnimationFrame(watch) }
  watch()
  for (const key of 'moving') { draft += key; type(area, draft); positions.add(viewport.scrollTop); await pause(50) }
  watching = false
  check('typing never moves the chat', positions.size === 1, [...positions])
  type(area, '')
  await pause()

  update({ messages: compacting, terminals: [terminal], busy: true })
  await pause(900)
  const divider = document.querySelector('[role="separator"][aria-label="Compacting context"]')!.getBoundingClientRect()
  const panel = [...document.querySelectorAll('p')].find(node => node.textContent === 'Running')!.closest('.ui-border-chat-input')!.getBoundingClientRect()
  check('compaction keeps a margin to the running panel', panel.top - divider.bottom >= 20, [panel.top, divider.bottom, gap()])

  update({ connection: 'offline' })
  await pause()
  check('a lost connection is announced', document.body.textContent!.includes('No connection'))
  update({ connection: 'online' })
  document.getElementById('results')!.textContent = results.join('\n')
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
