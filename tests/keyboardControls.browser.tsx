// Serve with `bun run dev`, then open /tests/keyboardControls.browser.html.
import { createRoot } from 'react-dom/client'
import { ConnectionsView } from '../src/components/layout/ConnectionsView'
import { WorkspaceWorkbench } from '../src/components/workspace/Workbench'
import { configureRuntimeTransport, type McpInfo } from '../src/lib/api'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

const calls: string[] = []
const mcp: McpInfo = { name: 'Keyboard MCP', transport: 'http', url: 'https://example.com/mcp', excluded_by_default: false, loaded: true }
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } })
configureRuntimeTransport({
  request: async (route: string) => {
    calls.push(route)
    const url = new URL(route, location.origin)
    if (url.pathname === '/capabilities') return json({ mcps: [mcp], hooks: [], commands: [], skills: [], rules: [] })
    if (url.pathname === '/configuration/entries/mcps/Keyboard%20MCP') return json({ exists: true, revision: 'test', value: mcp })
    if (url.pathname === '/workspace/files') return json({ entries: url.searchParams.get('path') === 'folder'
      ? [{ name: 'nested.txt', path: 'folder/nested.txt', type: 'file', size: 6 }]
      : [{ name: 'folder', path: 'folder', type: 'directory', size: 0 }, { name: 'mouse.txt', path: 'mouse.txt', type: 'file', size: 5 }] })
    if (url.pathname === '/workspace/file') return json({ path: url.searchParams.get('path'), content: 'hello', size: 5 })
    return new Response(`Unexpected request: ${route}`, { status: 500 })
  },
} as unknown as RuntimeTransport)

const root = createRoot(document.getElementById('root')!)
const pause = () => new Promise(resolve => setTimeout(resolve, 100))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const wait = async (check: () => unknown, label: string) => {
  for (let i = 0; i < 100; i++) { if (check()) return; await pause() }
  throw new Error(`Timed out: ${label}; calls: ${calls.join(', ')}; focus: ${document.activeElement?.outerHTML.slice(0, 300)}`)
}
const key = (element: Element, value: string) => {
  const event = new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })
  element.dispatchEvent(event)
  return event
}
const count = (prefix: string) => calls.filter(route => route.startsWith(prefix)).length
const field = (title: string, described = true) => {
  const label = [...document.querySelectorAll<HTMLLabelElement>('label')].find(item => item.textContent === title)!
  const input = document.getElementById(label?.htmlFor) as HTMLInputElement | HTMLTextAreaElement | null
  assert(input && input.labels?.[0] === label, `${title}: explicit label targets input`)
  const description = input?.getAttribute('aria-describedby')
  if (described) assert(description && document.getElementById(description)?.textContent, `${title}: description resolves`)
  return input!
}

async function run() {
  root.render(<ConnectionsView mcps={[mcp]} onRefresh={() => {}} />)
  for (const activation of ['Enter', ' ', 'click']) {
    await wait(() => document.querySelector('[role="button"] h2')?.textContent === mcp.name, 'capability card')
    const card = document.querySelector<HTMLElement>('[role="button"]')!
    const before = count('/configuration/entries/mcps/')
    card.focus()
    if (activation === 'click') card.click()
    else assert(key(card, activation).defaultPrevented, `${activation}: default scrolling/activation prevented`)
    await wait(() => [...document.querySelectorAll('label')].some(label => label.textContent === 'Included tools'), 'MCP editor')
    assert(count('/configuration/entries/mcps/') === before + 1, `${activation}: capability opens once`)
    for (const title of ['Included tools', 'Excluded tools', 'HTTP headers']) field(title)
    field('Server URL', false)
    document.querySelector<HTMLButtonElement>('[aria-label="Close capability editor"]')!.click()
  }
  root.render(<div style={{ height: 650, width: 1100 }}><WorkspaceWorkbench view="files" active chatName="test" workspaceRoot="/workspace" onClose={() => {}} /></div>)
  await wait(() => [...document.querySelectorAll('[role="treeitem"]')].some(item => item.textContent === 'folder'), 'loaded file tree')
  await pause()
  const tree = document.querySelector<HTMLElement>('[role="tree"]')!
  tree.focus()
  key(tree, 'Home'); await pause()
  key(tree, 'ArrowRight')
  await wait(() => [...document.querySelectorAll('[role="treeitem"]')].some(item => item.textContent?.includes('nested.txt')), 'keyboard lazy folder load')
  assert(count('/workspace/files?path=folder') === 1, 'ArrowRight loads a folder once')
  key(tree, 'ArrowDown'); await pause(); key(tree, ' ')
  await wait(() => count('/workspace/file?path=folder%2Fnested.txt') === 1, 'Space opens nested file')
  await pause()
  const folder = [...document.querySelectorAll<HTMLElement>('[role="treeitem"]')].find(item => item.textContent === 'folder')!
  key(tree, 'Home'); await pause(); key(tree, 'ArrowLeft'); await pause()
  assert(folder.getAttribute('aria-expanded') === 'false', 'ArrowLeft collapses folder')
  const clickRow = (row: HTMLElement) => (row.querySelector<HTMLElement>('.h-full.w-full') ?? row).click()
  clickRow(folder); await pause()
  assert(folder.getAttribute('aria-expanded') === 'true', 'one mouse click opens folder without double toggle')
  assert(count('/workspace/files?path=folder') === 1, 'reopening uses loaded children')
  const mouseFile = [...document.querySelectorAll<HTMLElement>('[role="treeitem"]')].find(item => item.textContent === 'mouse.txt')!
  clickRow(mouseFile)
  await wait(() => count('/workspace/file?path=mouse.txt') > 0, 'mouse opens file')
  await pause()
  assert(count('/workspace/file?path=mouse.txt') === 1, 'one mouse click dispatches file activation once')
  document.getElementById('results')!.textContent = 'PASS: capability Enter/Space/click; explicit field labels/descriptions; tree ArrowRight/Left lazy loading, Space file open, single mouse dispatch'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
