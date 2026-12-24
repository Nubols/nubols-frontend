// Switching chats and coming back to the app: what was on screen stays until
// the runtime answers, failed requests are asked again, and a dropped event
// stream reattaches.
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useChat } from '../src/hooks/useChat'
import { useConnection } from '../src/hooks/useConnection'
import { configureRuntimeTransport } from '../src/lib/api'

let failing = false
let hold: Promise<void> | null = null
let terminals: 'answer' | 'lost' = 'answer'
let terminalsHold: Promise<void> | null = null
let eventStreams = 0
let dropEvents = () => {}
let emitEvent: (event: unknown) => void = () => {}
// Chat "c" has a turn running: history holds only its finished steps, and
// rejoining the turn replays it from its start.
let running = true
let page = 0
let turn: { onEvent: (event: unknown) => void; onDone?: () => void } | null = null
const question = { role: 'user', content: 'Long task', history_start_index: 0, history_end_index: 0 }
const firstStep = { role: 'assistant', content: 'Step one. ', history_start_index: 1, history_end_index: 1 }
const lastStep = { role: 'assistant', content: 'Step one. Step two. Step three.', history_start_index: 1, history_end_index: 1 }
configureRuntimeTransport({
  request: async path => {
    if (failing) throw new TypeError('Failed to fetch')
    if (path.endsWith('/a/terminals')) {
      await terminalsHold
      if (terminals === 'lost') throw new TypeError('Failed to fetch')
      return Response.json({ items: [{ name: 'bash-6', command: 'sleep 60', interactive: false, started_at_ms: 1, running: true }] })
    }
    const name = /^\/chat\/([^/?]+)\?/.exec(path)?.[1]
    if (!name) return Response.json(path.includes('/queue') || path.includes('/terminals') ? { items: [] } : [])
    await hold
    if (name === 'c') { page++; return Response.json({ messages: running ? [question, firstStep] : [question, lastStep], first_index: 0, has_more: false }) }
    return Response.json({ messages: [{ role: 'user', content: `Question ${name}`, history_start_index: 0 }, { role: 'assistant', content: `Answer ${name}`, history_start_index: 1 }], first_index: 0, has_more: false })
  },
  reconnectingStream: () => ({ cancel() {} }),
  stream(path, options) {
    if (path.includes('/events')) {
      eventStreams++
      dropEvents = () => options.onError?.(new Error('dropped') as never)
      emitEvent = options.onEvent as (event: unknown) => void
    } else if (path.startsWith('/chat/c') && running) turn = options as never
    else if (!options.init?.body) queueMicrotask(() => options.onCompleteStatus?.(204))
    return { cancel() {} }
  },
})

type Seen = { chat: ReturnType<typeof useChat>; connection: ReturnType<typeof useConnection> }
const seen: { current: Seen | null } = { current: null }
const go: { current: (name: string) => void } = { current: () => {} }
// Switching runtime remounts the workspace, opening the clicked chat.
const switchTo: { current: (runtime: string, name: string) => void } = { current: () => {} }
export function App() {
  const [runtime, setRuntime] = useState({ id: 'cloud', name: 'a' })
  useEffect(() => { switchTo.current = (id, name) => setRuntime({ id, name }) }, [])
  return <Workspace key={runtime.id} runtime={runtime.id} first={runtime.name} />
}
function Workspace({ runtime, first }: { runtime: string; first: string }) {
  const [name, setName] = useState<string | null>(first)
  const chat = useChat(name, null, undefined, runtime)
  const connection = useConnection()
  useEffect(() => { seen.current = { chat, connection }; go.current = setName }, [chat, connection])
  return null
}
createRoot(document.getElementById('root')!).render(<App />)

const pause = (ms = 120) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const chat = () => seen.current!.chat
const text = () => JSON.stringify(chat().messages)
const until = async (check: () => boolean, label: string, ms = 5000) => {
  await pause(0)
  for (let waited = 0; waited < ms && !check(); waited += 50) await pause(50)
  assert(check(), label)
}
// What the app does when a phone brings it back to the front.
const resume = async () => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
  document.dispatchEvent(new Event('visibilitychange'))
  const now = Date.now
  Date.now = () => now() + 60_000
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  await pause()
  Date.now = now
}

async function run() {
  await until(() => Boolean(seen.current), 'the app mounts')
  await until(() => text().includes('Answer a') && chat().synced, 'the first chat loads')
  go.current('b')
  await until(() => text().includes('Answer b'), 'the second chat loads')

  let release = () => {}
  hold = new Promise(resolve => { release = resolve })
  go.current('a'); await pause()
  assert(text().includes('Answer a') && !chat().loading && !chat().synced, 'an opened chat shows at once and says it is still connecting')
  hold = null; release()
  await until(() => chat().synced, 'the runtime\'s answer ends connecting')

  go.current('b'); await until(() => chat().synced, 'the second chat again')
  terminalsHold = new Promise(resolve => { release = resolve })
  go.current('a'); await pause()
  assert(text().includes('Answer a') && !chat().synced, 'still connecting while its running commands are unknown')
  terminals = 'lost'; terminalsHold = null; release(); await pause()
  assert(!chat().synced, 'a lost request for them is not an answer')
  terminals = 'answer'
  await until(() => chat().synced, 'it is asked for again')
  assert(chat().terminals.length === 1, 'and they show when connecting ends')

  const reply = () => chat().messages.filter(row => row.role === 'assistant').map(row => row.blocks.map(block => 'content' in block ? block.content : '').join('')).join('|')
  go.current('c')
  await until(() => turn !== null, 'the running turn is rejoined')
  for (const content of ['Step one. ', 'Step two. ']) turn!.onEvent({ type: 'text', content })
  await until(() => reply() === 'Step one. Step two. ', 'the running reply streams')
  const id = chat().messages.at(-1)!.id
  go.current('a'); await until(() => chat().synced && text().includes('Answer a'), 'another chat opens')
  turn = null
  const pages = page
  go.current('c'); await pause(30)
  assert(reply() === 'Step one. Step two. ', 'the running reply shows whole at once')
  await until(() => page > pages && turn !== null && chat().synced, 'the saved page arrives'); await pause()
  assert(reply() === 'Step one. Step two. ', `the saved page does not cut it: ${reply()}`)
  turn!.onEvent({ type: 'text', content: 'Step one. ' }); await pause()
  assert(reply() === 'Step one. Step two. ', `nor does the start of its replay: ${reply()}`)
  turn!.onEvent({ type: 'text', content: 'Step two. ' }); turn!.onEvent({ type: 'text', content: 'Step' }); await pause()
  assert(reply() === 'Step one. Step two. Step' && chat().messages.at(-1)!.id === id, 'then it goes on in the same row')
  go.current('a'); await until(() => chat().synced, 'away again')
  running = false
  go.current('c'); await pause(30)
  assert(reply().startsWith('Step one. Step two. Step'), 'a turn that ended meanwhile shows what was seen')
  await until(() => reply() === 'Step one. Step two. Step three.', 'then its saved reply')
  go.current('a'); await until(() => chat().synced, 'back to the first chat')

  hold = new Promise(resolve => { release = resolve })
  switchTo.current('local', 'a'); await pause()
  assert(!text().includes('Answer') && chat().loading, 'another runtime does not show this one\'s chat of the same name')
  switchTo.current('cloud', 'b'); await pause()
  assert(text().includes('Answer b') && !chat().loading && !chat().synced, 'back on a runtime its opened chats show at once')
  hold = null; release()
  await until(() => chat().synced, 'and are brought up to date')
  go.current('a'); await until(() => chat().synced && text().includes('Answer a'), 'the first chat again')

  failing = true
  await resume()
  assert(text().includes('Answer a') && !chat().loading, 'coming back without a network keeps the chat on screen')
  assert(!chat().synced, 'and says it is connecting')
  failing = false
  await until(() => chat().synced && text().includes('Answer a'), 'the page is asked for again by itself')

  const before = eventStreams
  dropEvents()
  await until(() => eventStreams > before, 'a dropped event stream reattaches')
  emitEvent({ type: 'text', content: 'Woken by a hook' })
  await until(() => text().includes('Woken by a hook'), 'and new events show')

  seen.current!.connection.connected(); await pause()
  assert(seen.current!.connection.connection === 'online', 'an answering runtime is online')
  seen.current!.connection.disconnected(); await pause()
  assert(seen.current!.connection.connection !== 'offline', 'a blip is not announced')
  await until(() => seen.current!.connection.connection === 'offline', 'a lasting failure is')
  seen.current!.connection.connected(); await pause()
  assert(seen.current!.connection.connection === 'online', 'and it clears when the runtime answers')
  document.getElementById('results')!.textContent = 'PASS: cached switch, runtime switch, running reply kept, resume without network, page retry, event stream reattach, connection state'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack} ${seen.current && text()}` })
