// Serve with `bun run dev`, then open /tests/sidebarAgents.browser.html.
// A chat on an agent of its own shows that agent's icon at the end of its row.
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
  assert(!icon('Test') && !icon('Another pinned'), 'Default shows none')
  assert(icon('Create')!.querySelector('svg') && icon('gone')!.querySelector('.lucide-bot'), 'built-in and missing agents have one too')
  assert(!/Freehand$|Configurer/.test(row('Greeting').textContent! + row('Create').textContent!), 'the name is no longer written out')
  const right = (item: Element) => Math.round(item.getBoundingClientRect().right)
  const pin = (title: string) => row(title).querySelector('[aria-label="Pinned"]')!
  assert(right(icon('Greeting')!) === right(icon('Create')!) && right(icon('Greeting')!) === right(pin('Another pinned')) && right(pin('Another pinned')) === right(pin('A pinned')), 'icons line up with each other and with the pins')
  assert(right(icon('A pinned')!) < right(pin('A pinned')), 'a pinned chat shows both')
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
