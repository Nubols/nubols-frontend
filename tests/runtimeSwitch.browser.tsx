// Serve with `bun run dev`, then open /tests/runtimeSwitch.browser.html.
// Desktop mounts the workspace again when it switches runtime. A chat seen
// before shows its agent, model and security at once, also while it works.
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import WorkspaceApp from '../src/components/workspace/WorkspaceApp'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

localStorage.clear()
const CHAT = 'preview-design-system'
let answer: 'normal' | 'never' | 'fail' = 'normal'
let asked = 0
function runtime(): RuntimeTransport {
  const mock = createMockRuntimeTransport('streaming')
  return {
    ...mock,
    async request(path, init) {
      if (path.includes(`/chat/${CHAT}/session`)) {
        asked++
        if (answer === 'never') return new Promise(() => {})
        if (answer === 'fail') throw new TypeError('Failed to fetch')
        const session = await (await mock.request(path, init)).json()
        return Response.json({ ...session, agent: 'Frontend', model: 'gpt-5.2', security_mode: 'full', security_mode_override: 'full' })
      }
      const response = await mock.request(path, init)
      if (!/^\/chats(\?|$)/.test(path)) return response
      const body = await response.json()
      const run = { id: 'run-1', chat: CHAT, parent: null, source: 'chat', label: '', status: 'running', input_prompt: '', input_options: [], started_at_ms: Date.now() - 60000, updated_at_ms: Date.now() }
      return Response.json({ ...body, chats: body.chats.map((chat: { name: string }) => chat.name === CHAT ? { ...chat, run } : chat) })
    },
  }
}
const runtimes: Record<string, RuntimeTransport> = { a: runtime(), b: runtime(), c: runtime() }
const go: { current: (id: string, chat: string | null) => void } = { current: () => {} }
export function App() {
  const [current, setCurrent] = useState<{ id: string; chat: string | null }>({ id: 'b', chat: CHAT })
  useEffect(() => { go.current = (id, chat) => setCurrent({ id, chat }) }, [])
  return <WorkspaceApp key={current.id} transport={runtimes[current.id]} initialChat={current.chat}
    runtimeDirectory={{ id: current.id, label: current.id, order: ['a', 'b', 'c'], manage: () => {}, select: () => {}, peers: [], open: () => {} }} />
}
createRoot(document.getElementById('root')!).render(<App />)

const pause = (ms = 300) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const controls = () => document.querySelector('button[aria-label^="Agent:"]')?.parentElement
const shown = () => {
  const element = controls()
  return Boolean(element) && !element!.closest('[aria-busy]') ? element!.innerText.replace(/\s+/g, ' ') : 'hidden'
}
async function run() {
  await pause(2500)
  const before = shown()
  assert(document.querySelector('[aria-label="Stop response"]'), 'the chat is working')
  assert(before.includes('Frontend') && before.includes('GPT-5.2'), `the chat's settings load: ${before}`)
  go.current('a', null)
  await pause(600)
  answer = 'never'
  go.current('b', CHAT)
  await pause(200)
  assert(shown() === before, `back on the runtime they show before it answers: ${shown()}`)
  answer = 'fail'; asked = 0
  go.current('c', CHAT)
  await pause(900)
  assert(asked >= 2, `a failed request is repeated: ${asked}`)
  answer = 'normal'
  await pause(2500)
  assert(shown() === before, `and the settings then show: ${shown()}`)
  document.getElementById('results')!.textContent = 'PASS: settings on a runtime switch'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
