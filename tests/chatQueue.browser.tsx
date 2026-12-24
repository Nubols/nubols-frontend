// The chat queue in the web UI (Desktop uses the same): sending while a reply
// runs queues the message with the runtime; the queue above the composer shows
// the user's messages and hooks in run order; the user can steer with or take
// back their own messages, never hooks; a queued message's turn shows the
// user's bubble, then the reply.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ChatPanel } from '../src/components/layout/ChatPanel'
import { useChat } from '../src/hooks/useChat'
import { configureRuntimeTransport } from '../src/lib/api'
import '../src/index.css'

const requests: { path: string; method: string; body?: unknown }[] = []
let chatEvents: (event: unknown) => void = () => {}
const noop = () => {}
configureRuntimeTransport({
  request: async (path, init) => {
    const method = init?.method ?? 'GET'
    requests.push({ path, method, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (path === '/chat/q' || path.startsWith('/chat/q?')) return Response.json({ messages: [] })
    if (path === '/chat/q/queue' && method === 'GET') return Response.json({ items: [] })
    if (path === '/chat/q/queue') {
      if (String(init?.body).includes('Rejected draft')) {
        return Response.json({ error: 'Queue is unavailable' }, { status: 503 })
      }
      return Response.json({ ok: true, id: 'm1' })
    }
    if (path.startsWith('/chat/q/queue/')) return Response.json({ ok: true })
    return Response.json([])
  },
  reconnectingStream: () => ({ cancel() {} }),
  stream(path, options) {
    const emit = options.onEvent as (event: unknown) => void
    if (path === '/chat/q/events') { chatEvents = emit; return { cancel() {} } }
    if (!options.init?.body) return { cancel() {} }
    // The user's own reply keeps running for the whole test.
    setTimeout(() => {
      emit({ type: 'user_accepted', message_index: 0, created_at_ms: 1, request_id: 'run' })
      emit({ type: 'text', content: 'Working on it' })
    }, 0)
    return { cancel() {} }
  },
})

export function App() {
  const [name, setName] = useState<string | null>(null)
  const chat = useChat(name)
  return <>
    <div className="runtime-main-pane flex h-[700px] w-full">
      <ChatPanel chatName={name} {...chat} pendingInput={null} session={null} agents={[]} pendingAgent={null}
        onSend={text => chat.send(text)} onAbort={chat.abort} onRespond={noop} onSwitchAgent={noop}
        onSteerQueued={chat.steerQueued} onTakeBackQueued={chat.takeBackQueued} />
    </div>
    <button id="start" onClick={() => { setName('q'); void chat.send('Hello', 'q') }}>Start</button>
  </>
}
createRoot(document.getElementById('root')!).render(<App />)

const pause = (ms = 150) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const composer = () => document.querySelector<HTMLTextAreaElement>('textarea')!
const type = (text: string) => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(composer(), text)
  composer().dispatchEvent(new Event('input', { bubbles: true }))
}
const queuePanel = () => document.querySelector<HTMLElement>('[aria-label="Queued"]')
const until = async (check: () => boolean, label: string) => {
  for (let i = 0; i < 40 && !check(); i++) await pause(100)
  assert(check(), label)
}

async function run() {
  await pause()
  document.getElementById('start')!.click(); await pause()
  await until(() => Boolean(document.body.textContent?.includes('Working on it')), 'the reply is running')
  assert(composer().placeholder === 'Queue a message…', 'a busy chat invites queueing')
  assert(document.querySelector('[aria-label="Stop response"]'), 'with no text the button stops the reply')

  type('Second thought'); await pause()
  assert(document.querySelector('[aria-label="Queue message"]'), 'with text the button queues')
  composer().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await pause()
  const queued = requests.find(entry => entry.path === '/chat/q/queue' && entry.method === 'POST')
  assert(queued && (queued.body as { message: string }).message === 'Second thought', 'Enter queues with the runtime')
  assert(composer().value === '', 'the composer clears')
  assert(![...document.querySelectorAll('[data-message-id]')].some(node => node.textContent?.includes('Second thought')),
    'a queued message is not in the transcript yet')

  type('Rejected draft'); await pause()
  composer().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await until(() => composer().value === 'Rejected draft', 'a rejected queue submission restores the draft')
  await until(() => Boolean(document.querySelector('[role="alert"]')?.textContent?.includes('Queue is unavailable')),
    'a rejected queue submission shows an error by the composer')
  type(''); await pause()

  // The runtime's queue: the user's message, then a hook that arrived after it.
  chatEvents({ type: 'queue', items: [
    { id: 'm1', kind: 'message', label: 'Second thought', content: 'Second thought', steer: false },
    { id: 'h1', kind: 'hook', label: 'ping', content: 'ping arrived', steer: false },
  ] }); await pause()
  const panel = queuePanel()
  assert(panel, 'the queue shows above the composer')
  const rows = [...panel!.children].slice(1)
  assert(rows.length === 2 && rows[0].textContent?.includes('Second thought') && rows[1].textContent?.includes('ping'),
    'messages and hooks in run order')
  assert(rows[0].querySelectorAll('button').length === 2 && rows[1].querySelectorAll('button').length === 0,
    'only the user\'s own messages can be steered or taken back')

  rows[0].querySelector<HTMLElement>('button[aria-label^="Steer"]')!.click(); await pause()
  assert(requests.some(entry => entry.path === '/chat/q/queue/m1/steer' && entry.method === 'POST'), 'Steer asks the runtime')

  // A steered message leaves the queue; one still waiting can be edited.
  assert(!queuePanel()?.querySelector('button[aria-label="Edit"]'), 'a steered message can no longer be edited')
  chatEvents({ type: 'queue', items: [
    { id: 'm2', kind: 'message', label: 'Second thought', content: 'Second thought', steer: false },
    { id: 'h1', kind: 'hook', label: 'ping', content: 'ping arrived', steer: false },
  ] }); await pause()
  queuePanel()!.querySelector<HTMLElement>('button[aria-label="Edit"]')!.click(); await pause()
  assert(requests.some(entry => entry.path === '/chat/q/queue/m2' && entry.method === 'DELETE'), 'Edit takes it back')
  assert(composer().value === 'Second thought', 'and puts it in the composer')

  chatEvents({ type: 'queue', items: [] })
  await until(() => !queuePanel(), 'an empty queue hides')

  // A queued message's turn: the user's bubble, then the reply.
  chatEvents({ type: 'queued_turn_start', message: { role: 'user', content: 'Queued question', created_at_ms: 5 } })
  chatEvents({ type: 'text', content: 'Queued answer' })
  chatEvents({ type: 'hook_end', hook: '' }); await pause()
  const transcript = [...document.querySelectorAll('[data-message-id]')].map(node => node.textContent ?? '')
  const question = transcript.findIndex(text => text.includes('Queued question'))
  assert(question >= 0 && transcript.slice(question + 1).some(text => text.includes('Queued answer')),
    'the queued message and its reply appear in order')

  document.getElementById('results')!.textContent = 'PASS: queueing while busy, queue panel order, steer, take back, queued turn rendering'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
