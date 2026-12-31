// The agent is in Sandbox: a new chat starts in Default on Windows, where that
// cannot run, and in Sandbox in a WSL folder.
import { createRoot, type Root } from 'react-dom/client'
import WorkspaceApp from '../src/components/workspace/WorkspaceApp'
import { PROFILE_KEY } from '../src/lib/localProfile'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

const mock = createMockRuntimeTransport()
let sent: { security_mode?: string } | null = null
const transport: RuntimeTransport = {
  ...mock,
  request: async (path, init) => {
    if (path === '/runtime/capabilities') return Response.json({ host: { os: 'windows', distributions: ['Ubuntu'], mode: 'folder' }, features: {} })
    const response = await mock.request(path.split(/[?&]wsl=/)[0], init)
    if (!/^\/agents(\?|$)/.test(path)) return response
    const body = await response.json()
    return Response.json({ ...body, default: { ...body.default, security_mode: 'sandbox' } })
  },
  stream(path, options) {
    if (!options.init?.body) return mock.stream(path, options)
    sent = JSON.parse(String(options.init.body))
    return { cancel() {} }
  },
}
const pause = (ms = 150) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const mode = () => [...document.querySelectorAll('button[aria-label^="Security mode:"]')].filter(node => node.getClientRects().length).at(-1)?.getAttribute('aria-label')
let root: Root | undefined
async function open(workspace: string) {
  root?.unmount()
  localStorage.clear()
  const saved = new Map([[PROFILE_KEY, JSON.stringify({ workspace, welcomeComplete: true })]])
  root = createRoot(document.getElementById('root')!)
  root.render(<WorkspaceApp transport={transport} environment="local" enableWelcome={false}
    profileStorage={{ getItem: key => saved.get(key) ?? null, setItem: (key, value) => { saved.set(key, value) } }} />)
  await pause(1500)
}
async function run() {
  await open('C:\\Users\\me\\app')
  assert(mode() === 'Security mode: Default', `on Windows it starts in Default: ${mode()}`)
  const box = [...document.querySelectorAll<HTMLTextAreaElement>('[data-composer] textarea')].filter(node => node.getClientRects().length).at(-1)!
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'hello')
  box.dispatchEvent(new Event('input', { bubbles: true }))
  await pause(60)
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await pause(500)
  assert(sent?.security_mode === 'default', `and says so to the runtime: ${JSON.stringify(sent)}`)
  assert(mode() === 'Security mode: Default', `the chat stays in Default: ${mode()}`)
  await open('\\\\wsl.localhost\\Ubuntu\\home\\me\\app')
  assert(mode() === 'Security mode: Sandbox', `in WSL it starts in Sandbox: ${mode()}`)
}
const results = document.getElementById('results')!
run().then(() => { results.textContent = 'PASS' }, error => { results.textContent = `FAIL ${error}` })
