// Serve with `bun run dev`, then open /tests/machinePages.browser.html on a wide window.
// Agents, Capabilities, Search and Usage with three machines: this one, a computer this device may not change, and one that is off.
import { Cloud, Laptop, Monitor } from 'lucide-react'
import { createRoot } from 'react-dom/client'
import WorkspaceApp from '../src/components/workspace/WorkspaceApp'
import { PersonalDashboard } from '../src/dashboard/PersonalDashboard'
import { runtimeUsageDataSource } from '../src/dashboard/runtimeUsage'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

const calls: string[] = []
const one = new URLSearchParams(location.search).has('one')
const totals = (tokens: number) => ({ inputTokens: tokens, outputTokens: 0, cachedTokens: 0, reasoningTokens: 0, totalTokens: tokens, modelTurns: 4, estimatedCostMicrousd: tokens, cacheSavingsMicrousd: 0 })
const today = new Date().toISOString().slice(0, 10)
const usage = (days: number, tokens: number) => ({
  rangeDays: days, scope: 'local', timezone: 'UTC', currency: 'USD', totals: totals(tokens),
  sessions: [{ sessionId: 's', displayName: 'A session', lastOccurredAt: 1, ...totals(tokens) }],
  models: [{ provider: 'openai', model: 'gpt-6.3-astra', ...totals(tokens) }],
  timeline: [{ date: today, ...totals(tokens) }], modelTimeline: [{ date: today, provider: 'openai', model: 'gpt-6.3-astra', ...totals(tokens) }],
})
function machine(name: string, tokens: number): RuntimeTransport {
  const mock = createMockRuntimeTransport()
  return { ...mock, request: async (path, init) => {
    calls.push(`${name} ${init?.method ?? 'GET'} ${path}`)
    if (!tokens) throw new Error('Failed to fetch')
    if (path.startsWith('/usage?')) return new Response(JSON.stringify(usage(Number(path.split('=')[1]), tokens)))
    if (path.startsWith('/usage/limits')) return new Response(JSON.stringify({ askable: ['claude-agent'], windows: [{ provider: 'claude-agent', id: 'five_hour', usedPercent: tokens === 200 ? 20 : 60, windowMinutes: 300, resetsAt: Math.round(Date.now() / 1000) + 7200 }] }))
    return mock.request(path, init)
  } }
}
const cloud = machine('cloud', 1000), pc = machine('pc', 200), off = machine('off', 0)
const machines = [
  { id: 'cloud', label: 'Nubols Cloud', icon: <Cloud />, transport: cloud, environment: 'remote' as const },
  { id: 'pc', label: 'Home PC', icon: <Monitor />, transport: pc, environment: 'remote' as const, locked: 'Not from here.' },
  { id: 'off', label: 'Old laptop', icon: <Laptop />, transport: off, environment: 'remote' as const },
].slice(0, one ? 1 : 3)
const source = runtimeUsageDataSource(cloud, 'cloud')
createRoot(document.getElementById('root')!).render(<WorkspaceApp transport={cloud} environment="remote" enableWelcome={false}
  externalNavigation={[{ id: 'dashboard', label: 'Dashboard', icon: null, onSelect: () => {}, content: ({ active }) => <PersonalDashboard active={active} dataSource={source} /> }]}
  runtimeDirectory={{ id: 'cloud', label: 'Nubols Cloud', icon: <Cloud />, manage: () => {}, peers: [], machines, open: (id, chat) => calls.push(`OPEN ${id} ${chat}`), select: () => calls.push('SWITCHED') }} />)

const pause = (ms = 100) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const waitFor = async (condition: () => unknown, label: string) => {
  for (let attempt = 0; attempt < 60 && !condition(); attempt++) await pause()
  assert(condition(), label)
}
const main = () => document.querySelector<HTMLElement>('.runtime-main-pane')!
const text = () => main().innerText
const menu = (of: string) => main().querySelector<HTMLElement>(`[aria-label^="${of} of"]`)
const button = (name: string, scope: ParentNode = document) => [...scope.querySelectorAll<HTMLElement>('button, [role="button"]')].find(item => item.offsetWidth && (item.innerText.trim().split('\n')[0] === name || item.getAttribute('aria-label') === name))
const page = async (name: string) => { await waitFor(() => button(name), `${name} is in the sidebar`); button(name)!.click(); await pause(400) }
async function choose(of: string, name: string) {
  menu(of)!.click()
  await waitFor(() => document.querySelector('[role="option"]'), 'the machines are listed')
  ;[...document.querySelectorAll<HTMLElement>('[role="option"]')].find(item => item.textContent?.includes(name))!.click()
  await waitFor(() => menu(of)?.textContent?.includes(name), `${name} is chosen`)
  await pause(500)
}
const composer = () => main().querySelector('[placeholder="Describe to create a new agent"], [data-placeholder="Describe to create a new agent"], textarea')

async function run() {
  await page('Agents')
  if (one) {
    for (const [name, of] of [['Agents', 'Agents'], ['Capabilities', 'Capabilities'], ['Search', 'Search'], ['Dashboard', 'Usage']]) {
      await page(name)
      if (name === 'Dashboard') { button('Usage', main())!.click(); await pause(500); assert(!text().includes('By machine'), 'no list of one machine') }
      assert(!menu(of) && !text().includes('Nubols Cloud'), `${name} says nothing of machines`)
    }
    document.getElementById('results')!.textContent = 'PASS: one machine, nothing about machines'
    return
  }
  assert(menu('Agents')?.textContent?.includes('Nubols Cloud'), 'opens on the machine in use')
  assert(button('New Agent', main()) && composer(), 'which can be changed')
  calls.length = 0
  await choose('Agents', 'Home PC')
  await waitFor(() => text().includes('Change these on Home PC itself, in Agents'), 'says where to change them')
  assert(calls.some(call => call === 'pc GET /agents') && !button('New Agent', main()) && !composer(), 'its agents, only to read')
  ;[...main().querySelectorAll<HTMLElement>('article h2 button')].at(-1)!.click()
  await waitFor(() => button('Close agent builder', main()), 'an agent opens')
  assert(!button('Save changes', main()) && !calls.some(call => call.includes('/configuration/documents')), 'without a way to save it')
  button('Close agent builder', main())!.click(); await pause(300)
  await choose('Agents', 'Old laptop')
  await waitFor(() => text().includes('Can’t reach Old laptop'), 'says that it is off')

  await page('Capabilities')
  assert(menu('Capabilities')?.textContent?.includes('Nubols Cloud'), 'opens on the machine in use again')
  await choose('Capabilities', 'Home PC')
  assert(text().includes('in Capabilities') && !button('New MCP', main()) && calls.some(call => call.startsWith('pc GET /capabilities')), 'its capabilities, only to read')

  await page('Search')
  await waitFor(() => main().querySelectorAll('article').length > 1, 'chats of the machines')
  assert(menu('Search')?.textContent?.includes('All machines'), 'all of them')
  const rows = () => [...main().querySelectorAll<HTMLElement>('article')]
  assert(rows().some(row => row.innerText.includes('Home PC')) && rows().some(row => row.innerText.includes('Nubols Cloud')), 'each says its machine')
  assert(text().includes('Old laptop can’t be reached, so its chats aren’t included.'), 'and the one that is off is said')
  calls.length = 0
  rows().find(row => row.innerText.includes('Home PC'))!.click(); await pause()
  assert(calls.some(call => call.startsWith('OPEN pc ')), 'opens on its machine')
  await choose('Search', 'Home PC')
  await waitFor(() => rows().length && !text().includes('Old laptop'), 'only one machine')

  await page('Dashboard')
  button('Usage', main())!.click()
  await waitFor(() => text().includes('By machine'), 'usage of all of them')
  assert(menu('Usage')?.textContent?.includes('All machines') && text().includes('1,200'), 'added up')
  assert(text().includes('Old laptop isn’t included in these totals.'), 'and says what is missing')
  await waitFor(() => text().includes('60% used'), 'the plans of the machine in use')
  assert(menu('Plans')?.textContent?.includes('Nubols Cloud') && !text().includes('20% used'), 'only its own')
  await choose('Plans', 'Home PC')
  await waitFor(() => text().includes('20% used') && !text().includes('60% used'), 'another one, chosen there')
  assert(menu('Usage')?.textContent?.includes('All machines') && text().includes('1,200'), 'without changing the rest of the page')
  ;(window as { shoot?: boolean }).shoot = true; await pause(location.search.includes('shot') ? 3000 : 0)
  await choose('Usage', 'Home PC')
  await waitFor(() => !text().includes('By machine') && text().includes('200'), 'one machine')
  await choose('Plans', 'Nubols Cloud')
  await waitFor(() => text().includes('60% used') && text().includes('200') && menu('Usage')?.textContent?.includes('Home PC'), 'the plans of one, the usage of another')
  await choose('Plans', 'Old laptop')
  await waitFor(() => text().includes('Can’t reach Old laptop.'), 'and says when it cannot be asked')
  assert(!calls.includes('SWITCHED'), 'the machine in use never changed')
  document.getElementById('results')!.textContent = 'PASS: agents, capabilities, search and usage of any machine'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}\n${text().slice(0, 600)}` })
