// Serve with `bun run dev`, then open /tests/pageClose.browser.html on a phone-sized window (390 px wide).
// The X of every page that has one: across from the sidebar's button, also after scrolling. And what an agent of a computer this device may not change still lets you read.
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
async function closes(label: string, back: () => unknown) {
  const close = await waitFor(() => button(label, main()), `${label} is there`)
  const scroller = main().querySelector<HTMLElement>('.caption-scroll-viewport')!
  scroller.scrollTop = 0; await pause(500)
  const place = () => close.getBoundingClientRect(), before = place()
  const menu = button('Open sidebar')!.getBoundingClientRect()
  assert(Math.abs(before.top - menu.top) < 1 && Math.abs(before.height - menu.height) < 1 && Math.abs(innerWidth - before.right - menu.left) < 1,
    `${label}: across from the sidebar's button, not ${JSON.stringify([before, menu])}`)
  const title = document.createRange(); title.selectNodeContents(main().querySelector('h1')!)
  const words = title.getBoundingClientRect()
  assert(words.left > menu.right && words.right < before.left && Math.abs(words.top + words.height / 2 - before.top - before.height / 2) < 3, `${label}: level with the title, clear of it`)
  ;(scroller.firstElementChild as HTMLElement).style.minHeight = '200vh'
  scroller.scrollTop = 300; await pause(150)
  assert(scroller.scrollTop > 0, `${label}: the page scrolls`)
  assert(place().top === before.top && close.contains(document.elementFromPoint(before.left + 20, before.top + 20)), `${label}: stays while it scrolls`)
  close.click(); await waitFor(back, `${label}: closes`)
}
/** An agent or a capability has the arrow in the menu's place instead. */
async function goesBack(label: string, back: () => unknown) {
  const arrow = await waitFor(() => button(label), `${label} is there`)
  await waitFor(() => !document.querySelector('[data-page-menu]')!.matches(':not([inert])'), `${label}: in place of the menu`); await pause(500)
  assert(!main().querySelector('[aria-label^="Close agent"], [aria-label^="Close capability"]'), `${label}: without an X`)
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
  await closes('Back to Dashboard', () => button('Usage', main()))
  document.querySelector('#results')!.textContent = 'PASS: an agent and a capability go back by an arrow; the X stays across from the menu elsewhere; instructions can be read'
}
run().catch(error => { document.querySelector('#results')!.textContent = `FAIL: ${error.message}` })
