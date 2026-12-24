import { StrictMode, useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useChat } from '../src/hooks/useChat'
import { configureRuntimeTransport, type RunInfo } from '../src/lib/api'

let latest: ReturnType<typeof useChat>
let cancelled = 0
let finish = () => {}
const run = (source: string, status = 'running'): RunInfo => ({
  id: source, chat: 'a', parent: null, source, status, label: '',
  input_prompt: status === 'needs_input' ? 'Approve this task?' : '',
  input_options: status === 'needs_input' ? ['Allow', 'Deny'] : [],
  started_at_ms: 1, updated_at_ms: 1, cancellable: true,
})
configureRuntimeTransport({
  request: async path => Response.json(path.startsWith('/chat/')
    ? { messages: [{ role: 'user', content: `History ${path.split('/').at(-1)}` }] } : []),
  reconnectingStream: () => ({ cancel() {} }),
  stream(path, options) {
    if (!options.init?.body) {
      queueMicrotask(() => options.onCompleteStatus?.(204))
      return { cancel() {} }
    }
    let stopped = false
    setTimeout(() => {
      if (stopped) return
      options.onEvent({ type: 'text', content: 'Foreground reply' } as never)
      finish = () => options.onDone?.()
    }, 0)
    return { cancel() { stopped = true; cancelled++ } }
  },
})

export function App() {
  const [name, setName] = useState<string | null>('a')
  const [activeRun, setRun] = useState<RunInfo | null>(null)
  const chat = useChat(name, activeRun)
  useLayoutEffect(() => { latest = chat })
  return <>
    <button id="background" onClick={() => setRun(run('cron'))}>Background</button>
    <button id="approve" onClick={() => setRun(run('http', 'needs_input'))}>Approval</button>
    <button id="clear" onClick={() => setRun(null)}>Clear run</button>
    <button id="send" onClick={() => { void chat.send('Task') }}>Send</button>
    <button id="b" onClick={() => { setRun(null); setName('b') }}>Switch</button>
    <button id="new" onClick={() => { setRun(null); setName('new'); void chat.send('First task', 'new') }}>New chat and send</button>
    <output>{JSON.stringify({ loading: chat.loading, streaming: chat.streaming, input: chat.pendingInput, messages: chat.messages })}</output>
  </>
}
const root = createRoot(document.getElementById('root')!)
root.render(<StrictMode><App /></StrictMode>)
const pause = () => new Promise(resolve => setTimeout(resolve, 100))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const click = (id: string) => document.getElementById(id)!.click()
const text = () => JSON.stringify(latest.messages)
async function check() {
  await pause(); await pause()
  assert(!latest.loading && text().includes('History a'), 'initial history loads under Strict Mode')
  click('background'); await pause()
  assert(!latest.streaming, 'background run alone does not lock the composer')
  // A message sent during another run would queue, so that run ends first.
  click('clear'); await pause()
  click('send'); await pause()
  assert(latest.streaming && text().includes('Foreground reply'), 'foreground POST owns streaming')
  click('approve'); await pause()
  assert(latest.pendingInput?.prompt === 'Approve this task?', 'catalog input prompt is visible')
  click('background'); await pause()
  assert(latest.streaming && !latest.pendingInput, 'background snapshot preserves POST ownership and clears stale approval')
  click('b'); await pause(); await pause()
  assert(cancelled === 1, 'switching chats cancels the old foreground stream once')
  assert(!latest.streaming && !latest.loading && !latest.pendingInput, 'new chat has independent lifecycle flags')
  assert(text().includes('History b') && !text().includes('Foreground reply') && !text().includes('History a'), 'history cannot leak between chats')
  click('new'); await pause(); await pause()
  assert(latest.streaming && text().includes('First task') && text().includes('Foreground reply'), 'new-chat creation preserves the first live turn')
  finish(); await pause(); await pause()
  assert(!latest.streaming, 'durable completion unlocks the composer')
  void latest.send('Keep running')
  await pause()
  assert(latest.streaming, 'a new foreground stream is active before unmount')
  root.unmount()
  assert(cancelled === 2, 'unmount cancels the foreground reader once')
  document.getElementById('results')!.textContent = 'PASS: Strict Mode; catalog approvals; foreground/background ownership; chat switch cancellation and history isolation; new-chat first turn; unmount reader cleanup'
}
void check().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
