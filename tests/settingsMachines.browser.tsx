// Serve with `bun run dev`, then open /tests/settingsMachines.browser.html.
import { createRoot } from 'react-dom/client'
import { SettingsPage } from '../src/components/ui/settings-layout'
import WorkspaceApp from '../src/components/workspace/WorkspaceApp'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import { configureRuntimeHostServices } from '../src/runtime/hostServices'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

const calls: string[] = []
let picked: string | null = null
configureRuntimeHostServices({ chooseDirectory: async () => picked })
let slow = false
const phones = { on: true, ready: true, account: false, host: 'pc.test:7443', phones: [], problem: null, name: 'Home PC',
  request: { name: 'Chrome', number: '41 42' } as object | null }
/** A machine that notes what it is asked. Only a computer has remote controls. */
function machine(name: string, computer: boolean): RuntimeTransport {
  const mock = createMockRuntimeTransport()
  return { ...mock, request: async (path, init) => {
    calls.push(`${name} ${init?.method ?? 'GET'} ${path}`)
    if (slow && !init?.method) await new Promise(resolve => setTimeout(resolve, 1500))
    if (path.startsWith('/phone-access')) return new Response(JSON.stringify(computer ? phones : {}), { status: computer ? 200 : 404 })
    return mock.request(path, init)
  } }
}
const local = machine('local', true), cloud = machine('cloud', false)
const machines = [
  { id: 'local', label: 'Local', icon: null, transport: local, environment: 'local' as const, general: <p>Linux environment</p> },
  { id: 'cloud', label: 'Nubols Cloud', icon: null, transport: cloud, environment: 'remote' as const, general: <p>Cloud rows</p>, remoteControls: <SettingsPage title="Remote controls"><p>Cloud devices</p></SettingsPage> },
]
createRoot(document.getElementById('root')!).render(<WorkspaceApp transport={cloud} environment="remote" initialSettingsSection="general" enableWelcome={false}
  runtimeDirectory={{ id: 'cloud', label: 'Nubols Cloud', icon: null, manage: () => {}, peers: [{ id: 'local', label: 'Local', icon: null, transport: local }], machines, open: () => calls.push('SWITCHED'), select: () => calls.push('SWITCHED') }} />)

const pause = () => new Promise(resolve => setTimeout(resolve, 100))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const waitFor = async (condition: () => unknown, label: string) => {
  for (let attempt = 0; attempt < 50 && !condition(); attempt++) await pause()
  assert(condition(), label)
}
const text = () => document.querySelector('.settings-shell')?.textContent ?? ''
const menu = () => document.querySelector<HTMLElement>('[aria-label^="Settings of"]')
const section = (id: string) => document.querySelector<HTMLElement>(`[data-settings-section="${id}"]`)
async function choose(name: string) {
  menu()!.click()
  await waitFor(() => document.querySelector('[role="option"]'), 'the machines are listed')
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(item => item.textContent?.includes(name))
  option!.click()
  await waitFor(() => menu()?.textContent?.includes(name), `${name} is chosen`)
}
const browse = () => [...document.querySelectorAll<HTMLButtonElement>('.settings-shell button')].find(item => item.textContent === 'Browse')
async function run() {
  await waitFor(() => section('remote-controls'), 'settings opens, with remote controls')
  const groups = [...document.querySelectorAll<HTMLElement>('[data-settings-section]')].map(item => item.dataset.settingsSection).join()
  assert(groups === 'appearance,general,providers,models,remote-controls', 'the pages, in order: ' + groups)
  assert(menu()?.textContent?.includes('Nubols Cloud'), 'starts on the machine in use')
  assert(!text().includes('Linux environment'), "another machine's own rows stay out")
  await waitFor(() => [...document.querySelectorAll('[role="status"]')].some(item => item.textContent === 'A device is waiting'), 'says a device is waiting on the computer')

  assert(text().includes('Cloud rows'), 'its own rows are on General')
  assert(!browse(), "this computer's folders are not another machine's")
  section('models')!.click(); await pause()
  assert(!text().includes('Cloud rows'), 'and on no other page')

  await waitFor(() => calls.some(call => call === 'local GET /models'), 'the other machine loads before it is chosen')
  await pause(); slow = true
  await choose('Local')
  assert(document.querySelector('.settings-shell [role="switch"]:not(:disabled)') && !text().includes('Configure your provider') && !document.querySelector('.settings-shell [aria-busy]'), 'and shows at once: ' + text().slice(0, 300))
  slow = false
  section('general')!.click()
  await waitFor(() => text().includes('Linux environment'), "shows the chosen machine's rows")
  const folder = () => document.querySelector<HTMLInputElement>('#settings-workspace-folder')!
  const before = folder().value
  browse()!.click(); await pause()
  assert(folder().value === before, 'closing the folder window changes nothing')
  picked = 'C:\\work\\app'
  browse()!.click()
  await waitFor(() => folder().value === picked, 'the folder picked is shown')
  section('models')!.click(); await pause(); section('general')!.click()
  await waitFor(() => folder()?.value === picked, 'and kept')
  section('models')!.click()
  await waitFor(() => document.querySelector('.settings-shell [role="switch"]'), 'its models')
  assert(menu()?.textContent?.includes('Local'), 'the choice stays between pages')
  calls.length = 0
  document.querySelector<HTMLElement>('.settings-shell [role="switch"]')!.click()
  await waitFor(() => calls.some(call => call.startsWith('local ') && !call.includes(' GET ')), 'a change goes to the chosen machine')
  assert(!calls.some(call => call.startsWith('cloud ') && !call.includes(' GET ')), 'and only there: ' + calls)

  section('appearance')!.click(); await pause()
  assert(!menu(), 'the app itself has no machine')
  section('general')!.click(); await pause()
  await choose('Nubols Cloud')
  section('remote-controls')!.click()
  await waitFor(() => text().includes('Chrome wants to control'), 'opens where the device waits')
  await choose('Nubols Cloud')
  await waitFor(() => text().includes('Cloud devices'), "the host's own page for the other")
  assert(!calls.includes('SWITCHED'), 'the machine in use never changed')
  document.getElementById('results')!.textContent = 'PASS: settings of any machine, its remote controls and the waiting device'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}\n${text().slice(0, 400)}` })
