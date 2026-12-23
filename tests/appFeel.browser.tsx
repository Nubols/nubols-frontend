import { useEffect, useState } from 'react'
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

interface State { messages: ChatMessage[]; terminals: (typeof terminal)[]; busy: boolean; connection: Connection }
const setter: { current: (next: Partial<State>) => void } = { current: noop }
const update = (next: Partial<State>) => setter.current(next)
export function App() {
  const [state, setState] = useState<State>({ messages: history, terminals: [], busy: false, connection: 'online' })
  useEffect(() => { setter.current = next => setState(current => ({ ...current, ...next })) }, [])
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

  // The prompt rail: ticks for each prompt, a preview on hover, a click goes there.
  update({ messages: history, terminals: [], busy: false })
  await pause(900)
  const ticks = () => [...document.querySelectorAll<HTMLElement>('nav[aria-label="Prompts in this session"] button')]
  check('the rail has a tick per prompt', ticks().length === 14, ticks().length)
  const lit = ticks().filter(tick => tick.ariaCurrent)
  check('only the prompts on screen are lit', lit.length > 0 && lit.length < 8 && lit.at(-1) === ticks().at(-1), lit.length)
  ticks()[2].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
  await pause(250)
  const preview = document.querySelector('[data-prompt-preview]')?.textContent ?? ''
  check('hovering shows the prompt and its answer', preview.startsWith('Question 2:') && preview.includes('The composer keeps'), preview)
  ticks()[2].click()
  await pause(1200)
  const row = document.querySelector('[data-message-id="u2"]')!.getBoundingClientRect()
  const view = viewport.getBoundingClientRect()
  check('clicking goes to the prompt and stays there', Math.abs(row.top - view.top - 32) < 4, [row.top, view.top])

  // A running command counts its time; its command and output wrap alike.
  const command = 'cd /srv && for f in $(ls *.log); do grep -n "error" "$f" | sort -u; done && echo ' + 'x'.repeat(200)
  const call = { type: 'tool_call' as const, id: 'c1', name: 'bash', args: { cmd: command, description: 'Running fibonacci.py' }, startedAtMs: Date.now() - 10872000 }
  update({ messages: [text('cu', 'user', 'run it'), { id: 'ca', role: 'assistant', streaming: true, blocks: [call] }], busy: true })
  await pause(700)
  const timer = document.querySelector('[data-running-for]')?.textContent ?? ''
  check('a running command shows how long it has run', /^ · 3h 1m 1[2-5]s$/.test(timer), timer)
  await pause(1200)
  check('the time counts', document.querySelector('[data-running-for]')?.textContent !== timer)
  update({ messages: [text('cu', 'user', 'run it'), { id: 'ca', role: 'assistant', blocks: [{ ...call, result: { output: 'word '.repeat(120) + 'y'.repeat(300), exit_code: 0 } }] }], busy: false })
  await pause(500)
  document.querySelector<HTMLElement>('.group\\/tool')!.click()
  await pause(600)
  const scroller = document.querySelector<HTMLElement>('.tool-output-scroller')!
  check('command output wraps', scroller.scrollWidth <= scroller.clientWidth, [scroller.scrollWidth, scroller.clientWidth])
  check('the command is highlighted', scroller.querySelectorAll('span[style*="color"]').length > 5)

  // A message that wakes the agent sits right under the reply before it.
  const notice: ChatMessage = { id: 'n1', role: 'event', event: 'message', blocks: [{ type: 'notice', event: 'message', content: 'Message from Math Research\nhello', ok: true }] }
  update({ messages: [text('hu', 'user', 'go'), text('ha', 'assistant', 'All done.'), notice], busy: true })
  await pause(700)
  const top = (id: string) => document.querySelector(`[data-message-id="${id}"]`)!.getBoundingClientRect()
  const textEnd = [...document.querySelectorAll('[data-message-id="ha"] p')].at(-1)!.getBoundingClientRect().bottom
  check('a notice sits close under the reply it follows', top('n1').top - textEnd < 16, [top('n1').top, textEnd])
  await pause(100)

  update({ connection: 'offline' })
  await pause()
  check('a lost connection is announced', document.body.textContent!.includes('No connection'))
  update({ connection: 'online' })
  document.getElementById('results')!.textContent = results.join('\n')
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
