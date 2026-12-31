// An approval says what its command is for, and once answered the room it took
// closes with it, also while the turn goes on.
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { ChatPanel } from '../src/components/layout/ChatPanel'
import type { ChatMessage } from '../src/hooks/useChat'
import { configureRuntimeTransport, type PendingInput } from '../src/lib/api'
import '../src/index.css'

configureRuntimeTransport({ request: async () => Response.json([]), reconnectingStream: () => ({ cancel() {} }), stream: () => ({ cancel() {} }) })
const noop = () => {}
const call = (command: string, description: string) => ({ type: 'tool_call', id: command, name: 'bash', args: { command, description } })
const messages = [...Array.from({ length: 30 }, (_, index) => ({
  id: `m${index}`, role: index % 2 ? 'assistant' : 'user', content: '', blocks: [{ type: 'text', content: `Message ${index}` }],
})), { id: 'last', role: 'assistant', content: '', blocks: [call('make test', 'Run the tests'), call('make', 'Build it')] }] as unknown as ChatMessage[]
const pending = { prompt: 'Allow tool: Bash\n\nRun command: make test', options: ['Yes', 'Yes, and auto-accept for this turn', 'No'] } as unknown as PendingInput
const root = createRoot(document.getElementById('root')!)
const show = (input: PendingInput | null) => flushSync(() => root.render(<div className="runtime-main-pane flex h-[600px] w-full">
  <ChatPanel chatName="c" messages={messages} loading={false} streaming busy pendingInput={input} session={null} agents={[]} pendingAgent={null}
    onSend={noop} onAbort={noop} onRespond={noop} onSwitchAgent={noop} />
</div>))
const pause = (ms = 500) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const viewport = () => document.querySelector<HTMLElement>('[data-scroll-viewport]')!
const distance = () => viewport().scrollHeight - viewport().clientHeight - viewport().scrollTop
const reserve = () => document.querySelector<HTMLElement>('[data-panel-reserve]')!.offsetHeight
/** Where the last row is in every frame, until asked. */
const drawn = () => {
  const tops: number[] = []
  const at = () => [...document.querySelectorAll('[data-message-id]')].at(-1)!.getBoundingClientRect().top
  let going = true
  const frame = () => { tops.push(at()); if (going) requestAnimationFrame(frame) }
  tops.push(at()); requestAnimationFrame(frame)
  return () => { going = false; return tops }
}
async function run() {
  show(null); await pause(); viewport().scrollTop = viewport().scrollHeight; await pause(100)
  for (let round = 0; round < 2; round++) {
    const up = drawn()
    show(pending); await pause()
    const rises = up()
    assert(rises.every((top, index) => !index || top <= rises[index - 1] + 1) && new Set(rises.map(Math.round)).size > 4, `the chat goes up with it, little by little: ${rises.map(Math.round)}`)
    const title = [...document.querySelectorAll('.callout p')].map(node => node.textContent).join()
    assert(title === 'Allow tool: BashRun the tests', `its own purpose, not another call's: ${title}`)
    assert(reserve() > 40 && distance() <= 2, `the chat makes room for it: ${reserve()}`)
    const tops: number[] = []
    let going = true
    const frame = () => { tops.push(viewport().scrollTop); if (going) requestAnimationFrame(frame) }
    show(null); requestAnimationFrame(frame); await pause(); going = false
    assert(reserve() === 0 && distance() <= 2, `answered, the room closes: ${reserve()}, ${distance()} from the end`)
    assert(tops.every((top, index) => !index || top <= tops[index - 1] + 1), 'in one direction')
    assert(new Set(tops.map(Math.round)).size > 4, `little by little: ${new Set(tops).size} steps`)
  }
  // A command longer than the panel starts at its title, and scrolls to its end.
  show({ ...pending, prompt: `Allow tool: Bash\n\nRun command: ${'echo a command longer than one line of the panel, so that it needs all of its width to be read '.repeat(30)}` }); await pause()
  const callout = document.querySelector<HTMLElement>('.callout')!
  let scroller = callout.parentElement!
  while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!
  const panel = scroller.parentElement!.getBoundingClientRect()
  assert(scroller.scrollHeight > scroller.clientHeight + 100, 'a long command scrolls')
  assert(callout.querySelector('p')!.getBoundingClientRect().top >= panel.top, 'from its title')
  scroller.scrollTop = 1e6
  const answers = [...document.querySelectorAll('button')].find(button => button.textContent === 'Reject')!.getBoundingClientRect()
  assert(callout.getBoundingClientRect().bottom <= answers.top + 1, 'to its end, above the answers')
  assert(answers.bottom <= panel.bottom, 'which stay in the panel')
  assert(callout.offsetWidth > panel.width - 40, `over its whole width: ${callout.offsetWidth} of ${panel.width}`)
}
const results = document.getElementById('results')!
run().then(() => { results.textContent = 'PASS' }, error => { results.textContent = `FAIL ${error}` })
