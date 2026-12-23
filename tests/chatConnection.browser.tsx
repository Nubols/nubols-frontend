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
let eventStreams = 0
let dropEvents = () => {}
let emitEvent: (event: unknown) => void = () => {}
configureRuntimeTransport({
  request: async path => {
    if (failing) throw new TypeError('Failed to fetch')
    const name = /^\/chat\/([^/?]+)\?/.exec(path)?.[1]
    if (!name) return Response.json(path.includes('/queue') || path.includes('/terminals') ? { items: [] } : [])
    await hold
    return Response.json({ messages: [{ role: 'user', content: `Question ${name}`, history_start_index: 0 }, { role: 'assistant', content: `Answer ${name}`, history_start_index: 1 }], first_index: 0, has_more: false })
  },
  reconnectingStream: () => ({ cancel() {} }),
  stream(path, options) {
    if (path.includes('/events')) {
      eventStreams++
      dropEvents = () => options.onError?.(new Error('dropped') as never)
      emitEvent = options.onEvent as (event: unknown) => void
    } else if (!options.init?.body) queueMicrotask(() => options.onCompleteStatus?.(204))
    return { cancel() {} }
  },
})

type Seen = { chat: ReturnType<typeof useChat>; connection: ReturnType<typeof useConnection> }
const seen: { current: Seen | null } = { current: null }
const go: { current: (name: string) => void } = { current: () => {} }
export function App() {
  const [name, setName] = useState<string | null>('a')
  const chat = useChat(name)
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
  document.getElementById('results')!.textContent = 'PASS: cached switch, resume without network, page retry, event stream reattach, connection state'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack} ${seen.current && text()}` })
