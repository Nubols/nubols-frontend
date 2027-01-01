// Serve with `bun run dev`, then open /tests/pageClose.browser.html on a phone-sized window (390 px wide).
// The pages that go back by an arrow in the place of the sidebar's button. And what an agent of a computer this device may not change still lets you read.
import { Cloud, Monitor } from 'lucide-react'
import { createRoot } from 'react-dom/client'
import WorkspaceApp from '../src/components/workspace/WorkspaceApp'
import { PersonalDashboard } from '../src/dashboard/PersonalDashboard'
import { runtimeUsageDataSource } from '../src/dashboard/runtimeUsage'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

const mock = createMockRuntimeTransport()
const pc: RuntimeTransport = { ...mock, request: async (path, init) => {
  const response = await mock.request(path, init)
  if (path.split('?')[0] !== '/agents') return response
  const body = await response.json()
  body.default.instructions = 'You are Nubols.\n'.repeat(60)
  return new Response(JSON.stringify(body))
} }
const machines = [
  { id: 'cloud', label: 'Nubols Cloud', icon: <Cloud />, transport: mock, environment: 'remote' as const },
  { id: 'pc', label: 'Home PC', icon: <Monitor />, transport: pc, environment: 'remote' as const, locked: 'Not from here.' },
]
createRoot(document.getElementById('root')!).render(<WorkspaceApp transport={mock} environment="remote" enableWelcome={false}
  externalNavigation={[{ id: 'dashboard', label: 'Dashboard', icon: null, onSelect: () => {}, content: ({ active }) => <PersonalDashboard active={active} dataSource={runtimeUsageDataSource(mock, 'cloud')} /> }]}
  runtimeDirectory={{ id: 'cloud', label: 'Nubols Cloud', icon: <Cloud />, manage: () => {}, peers: [], machines, open: () => {}, select: () => {} }} />)

const pause = (ms = 100) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const waitFor = async <T,>(find: () => T, label: string) => {
  for (let attempt = 0; attempt < 60 && !find(); attempt++) await pause()
  assert(find(), label)
  return find()!
}
const main = () => document.querySelector<HTMLElement>('.runtime-main-pane')!
const button = (name: string, scope: ParentNode = document) => [...scope.querySelectorAll<HTMLElement>('button, [role="button"]')].find(item => item.offsetWidth && !item.closest('[inert]') && (item.innerText.trim().split('\n')[0] === name || item.getAttribute('aria-label') === name))
async function page(name: string) {
  const item = await waitFor(() => { button('Open sidebar')?.click(); return button(name, document.querySelector('[data-navigation-sidebar]')!) }, `${name} is in the sidebar`)
  await pause(400); item.click(); await pause(600)
}
/** An arrow in the menu's place, and no X. */
async function goesBack(label: string, back: () => unknown) {
  const arrow = await waitFor(() => button(label), `${label} is there`)
  await waitFor(() => !document.querySelector('[data-page-menu]')!.matches(':not([inert])'), `${label}: in place of the menu`); await pause(500)
  assert(!main().querySelector('[aria-label^="Close agent"], [aria-label^="Close capability"], [aria-label^="Close usage" i]'), `${label}: without an X`)
  arrow.click(); await waitFor(back, `${label}: goes back`); await pause(500)
  assert(button('Open sidebar') && getComputedStyle(document.querySelector('[data-page-menu]')!).opacity === '1', `${label}: the menu is back`)
}
async function run() {
  assert(innerWidth < 640, 'open it on a phone-sized window')
  await waitFor(() => document.querySelector('[data-navigation-sidebar]') && main(), 'the workspace'); await pause(500)
  await page('Agents')
  main().querySelector<HTMLElement>('[aria-label^="Agents of"]')!.click()
  ;(await waitFor(() => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(item => item.textContent?.includes('Home PC')), 'the machines')).click()
  await waitFor(() => main().innerText.includes('Not from here.'), 'an agent of the PC')
  ;[...main().querySelectorAll<HTMLElement>('article h2 button')].find(item => item.innerText === 'Default')!.click()
  const read = await waitFor(() => button('Read them', main()), 'Read them')
  await pause(400); read.scrollIntoView({ block: 'center' })
  const at = read.getBoundingClientRect()
  assert(read.contains(document.elementFromPoint(at.left + 5, at.top + 5)), 'Read them can be tapped')
  read.click()
  await waitFor(() => main().querySelector('[role="region"]')?.textContent?.includes('You are Nubols.'), 'and shows them')
  assert(main().querySelector<HTMLButtonElement>('[role="switch"]')!.disabled, 'the switch cannot be changed')
  assert(main().querySelector('[aria-label="Description"]')!.closest('[inert]') && main().querySelector('.document-panel')!.closest('[inert]'), 'nor the rest')
  assert([...main().querySelectorAll('textarea')].some(item => item.readOnly), 'nor its text')
  await goesBack('Back to agents', () => !button('Back to agents'))
  await page('Capabilities')
  button('New MCP', main())!.click()
  await goesBack('Back to capabilities', () => !button('Back to capabilities'))
  await page('Dashboard'); button('Usage', main())!.click()
  await goesBack('Back to Dashboard', () => !button('Back to Dashboard'))
  document.querySelector('#results')!.textContent = 'PASS: an agent, a capability and Usage go back by an arrow; instructions can be read'
}
run().catch(error => { document.querySelector('#results')!.textContent = `FAIL: ${error.message}` })
