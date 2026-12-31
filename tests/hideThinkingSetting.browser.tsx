// Serve with `bun run dev`, then open /tests/hideThinkingSetting.browser.html.
// Settings > Sessions: Hide thinking shows the runtime's value and saves a change; a failed save goes back.
import { createRoot } from 'react-dom/client'
import WorkspaceApp from '../src/components/workspace/WorkspaceApp'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import '../src/index.css'

const mock = createMockRuntimeTransport()
const saved: unknown[] = []
let fail = false
const transport = { ...mock, request: async (path: string, init?: RequestInit) => {
  if (path === '/configuration/defaults' && init?.method === 'PATCH') {
    saved.push(JSON.parse(String(init.body)))
    if (fail) return Response.json({ error: 'No' }, { status: 500 })
  }
  return mock.request(path, init)
} }
createRoot(document.getElementById('root')!).render(<WorkspaceApp transport={transport} initialSettingsSection="models" />)
const pause = (ms = 300) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const control = () => document.querySelector<HTMLButtonElement>('[role="switch"][aria-label="Hide thinking"]')
const on = () => control()?.getAttribute('aria-checked') === 'true'
async function run() {
  for (let attempt = 0; attempt < 30 && !control(); attempt++) await pause()
  assert(on(), 'on, as the runtime says')
  control()!.click(); await pause()
  assert(!on() && JSON.stringify(saved) === '[{"hide_thinking":false}]', `turned off and saved: ${JSON.stringify(saved)}`)
  fail = true; control()!.click(); await pause()
  assert(!on(), 'a failed save goes back')
  fail = false; control()!.click(); await pause()
  assert(on(), 'and on again')
}
const results = document.getElementById('results')!
run().then(() => { results.textContent = 'PASS' }, error => { results.textContent = `FAIL ${error}` })
