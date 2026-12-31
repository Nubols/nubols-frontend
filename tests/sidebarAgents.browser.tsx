// Serve with `bun run dev`, then open /tests/sidebarAgents.browser.html.
// A chat on an agent of its own shows that agent's icon at the start of its row, unless the chat runs or is unread.
import { createRoot } from 'react-dom/client'
import { Sidebar } from '../src/components/layout/Sidebar'
import { AgentCatalogContext } from '../src/hooks/agentCatalog'
import type { AgentInfo, ChatSession } from '../src/lib/api'
import '../src/index.css'

const noop = () => {}
const nothing = async () => {}
const agents = [{ name: 'Default' }, { name: 'freehand', icon: 'science', color: 'green' }, { name: 'configurer' }] as AgentInfo[]
const chats = [
  { name: 'a', display_name: 'Greeting and Initial Chat about many things', agent: 'freehand' },
  { name: 'b', display_name: 'Test', agent: 'Default' },
  { name: 'c', display_name: 'Create agent Freehand with only some tools', agent: 'configurer' },
  { name: 'd', display_name: 'An agent that is gone, with a long title too', agent: 'old-one' },
  { name: 'e', display_name: 'A pinned chat with a rather long title', agent: 'freehand', pinned_at_ms: 1 },
  { name: 'g', display_name: 'Unread on an agent', agent: 'freehand', unread: true },
  { name: 'h', display_name: 'Running on an agent', agent: 'freehand', background_terminals: 1 },
  { name: 'w', display_name: 'In WSL on an agent only it has', agent: 'linux-only', agent_icon: 'science', agent_color: 'orange', wsl: 'Ubuntu' },
  { name: 'f', display_name: 'Another pinned chat with a long title', pinned_at_ms: 1 },
] as ChatSession[]
createRoot(document.getElementById('root')!).render(<div className="flex h-[500px] w-full bg-[var(--color-surface-page)]"><AgentCatalogContext.Provider value={agents}>
  <Sidebar chats={chats} activeChat="a" activeView="sessions" onSelect={noop} onNew={noop} onNewInProject={noop} onDelete={nothing} onDeleteProject={nothing} onToggleHooks={nothing} onRename={nothing} onPin={nothing}
    onAgents={noop} onConnections={noop} onSearch={noop} onSettings={noop} brandLabel="Nubols" identityLabel="Test" identityInitial="T" externalNavigation={[]} overShader={false} />
</AgentCatalogContext.Provider></div>)

const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const row = (title: string) => [...document.querySelectorAll<HTMLElement>('.session-row')].find(item => item.textContent!.includes(title))!
const icon = (title: string) => row(title).querySelector<HTMLElement>('[aria-label^="Agent:"]')
async function run() {
  await new Promise(resolve => setTimeout(resolve, 1000))
  assert(icon('Greeting')?.ariaLabel === 'Agent: Freehand' && icon('Greeting')!.querySelector('.lucide-flask-conical'), `the icon chosen for the agent: ${icon('Greeting')?.innerHTML}`)
  assert(icon('Greeting')!.querySelector('svg')!.style.color === 'var(--color-data-series-3)' && !icon('Create')!.querySelector('svg')!.style.color, 'in the color chosen for it')
  assert(icon('In WSL')!.querySelector('.lucide-flask-conical') && icon('In WSL')!.querySelector('svg')!.style.color === 'var(--color-data-series-2)', 'one in WSL shows the icon its row names')
  assert(!icon('Test') && !icon('Another pinned'), 'Default shows none')
  assert(icon('Create')!.querySelector('svg') && icon('gone')!.querySelector('.lucide-bot'), 'built-in and missing agents have one too')
  assert(!/Freehand$|Configurer/.test(row('Greeting').textContent! + row('Create').textContent!), 'the name is no longer written out')
  const middle = (item: Element) => { const box = item.getBoundingClientRect(); return Math.round((box.left + box.right) / 2) }
  assert(!icon('Unread') && row('Unread').querySelector('[aria-label="Unread"]') && !icon('Running'), 'a running or unread chat shows that instead')
  const dot = middle(row('Unread').querySelector('[aria-label="Unread"]')!)
  assert(['Greeting', 'Create', 'gone', 'A pinned'].every(title => middle(icon(title)!) === dot), `icons take the unread dot's place: ${middle(icon('Greeting')!)} and ${dot}`)
  // Compared with the folder's icon, which sits in the same slot of its own row.
  const height = (svg: Element) => { const box = svg.getBoundingClientRect(), line = svg.closest('.sidebar-row')!.getBoundingClientRect(); return Math.round((box.top + box.bottom - line.top - line.bottom) * 5) / 10 }
  const folder = document.querySelector('.sidebar-row:not(.session-row) .sidebar-icon-slot svg')!
  assert(height(icon('Greeting')!.querySelector('svg')!) === height(folder), `icons sit as high as the folder's: ${height(icon('Greeting')!.querySelector('svg')!)} and ${height(folder)}`)
  const name = (title: string) => Math.round(row(title).querySelector('[data-session-select]')!.getBoundingClientRect().left)
  assert(name('Greeting') === name('Test') && icon('Greeting')!.getBoundingClientRect().right <= name('Greeting'), 'names stay in line, clear of the icons')
  const size = (item: Element) => { const box = item.getBoundingClientRect(); return `${Math.round(box.width * 10) / 10}x${Math.round(box.height * 10) / 10}` }
  const plain = row('Test').getBoundingClientRect()
  row('Test').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: plain.left + 60, clientY: plain.top + 10 }))
  await new Promise(resolve => setTimeout(resolve, 400))
  const icons = [...document.querySelectorAll('[role=menuitem] .lead-icon > svg')].map(size)
  const sidebar = size(icon('Greeting')!.querySelector('svg')!)
  assert(icons.length >= 3 && icons.every(item => item === sidebar), `menu icons are as big as the sidebar's (${sidebar}): ${icons.join(', ')}`)
  document.getElementById('results')!.textContent = 'PASS: chats show the icon of their agent; menu icons are as big'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
