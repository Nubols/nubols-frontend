// Serve with `bun run dev`, then open /tests/folderDrag.browser.html.
// A dragged folder stays under the pointer where it was grabbed; the others make room once its leading
// edge passes their middle; let go, it slides into its place. A closed machine always shows its arrow.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Sidebar } from '../src/components/layout/Sidebar'
import { RuntimeHeader } from '../src/components/layout/RuntimeSessions'
import { MachinesSettings } from '../src/components/workspace/MachinesSettings'
import { TooltipProvider } from '../src/components/ui/tooltip'
import type { ChatSession } from '../src/lib/api'
import { projectDragId, type SidebarOrder } from '../src/lib/projectGroups'
import '../src/index.css'

const noop = () => {}
const nothing = async () => {}
localStorage.clear()
const chat = (name: string, folder: string) => ({ name, display_name: name, cwd: `/p/${folder}`, workspace_root: '/p' }) as unknown as ChatSession
const chats = [chat('g1', 'game'), chat('g2', 'game'), chat('n1', 'nubols'), chat('n2', 'nubols'), chat('n3', 'nubols'), chat('c1', 'project-c'), chat('s1', 'src'), chat('s2', 'src')]
let saves = 0
export function Page() {
  const [order, setOrder] = useState<SidebarOrder>()
  return <TooltipProvider><div className="flex h-[900px] w-full bg-[var(--color-surface-page)]">
    {/* Another machine with folders of the same names, above: a drag must measure its own. */}
    <div className="absolute left-[560px] top-0 w-20">{['game', 'nubols', 'project-c', 'src'].map(name => <div key={name} data-sortable-key={projectDragId(`/p/${name}`)} className="h-1.5" />)}</div>
    <Sidebar chats={chats} activeChat="n2" activeView="sessions" onSelect={noop} onNew={noop} onNewInProject={noop} onDelete={nothing} onDeleteProject={nothing} onToggleHooks={nothing} onRename={nothing} onPin={nothing}
      order={order} onReorder={async next => { saves++; setOrder(next) }}
      onAgents={noop} onConnections={noop} onSearch={noop} onSettings={noop} brandLabel="Nubols" identityLabel="Test" identityInitial="T" externalNavigation={[]} overShader={false} />
    <div className="w-80 p-4"><MachinesSettings selected="a" onSelect={noop} machines={[{ id: 'a', label: 'Never read', icon: null, runtime: 'x' }, { id: 'b', label: 'Gone', icon: null, runtime: null }]}>{null}</MachinesSettings>{[true, false].map(open => <RuntimeHeader key={String(open)} label={open ? 'Opened' : 'Closed'} connection="online" open={open} onToggle={noop} />)}</div>
  </div></TooltipProvider>
}
createRoot(document.getElementById('root')!).render(<Page />)

const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const headers = () => [...document.querySelectorAll<HTMLElement>('.sidebar-row:not(.session-row)[class*="group/project"]')]
const header = (name: string) => headers().find(item => item.textContent!.includes(name))!
const top = (name: string) => header(name).getBoundingClientRect().top
const names = () => headers().sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(item => item.querySelector('.truncate')!.textContent).join()
const mouse = (type: string, target: EventTarget, x: number, y: number) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: x, clientY: y }))

async function run() {
  await pause(900)
  const before = names().split(',')
  const [first, held, next] = before
  assert(before.length === 4, `four folders: ${names()}`)
  const box = header(held).getBoundingClientRect(), x = box.left + 60, grabbed = box.top + 9
  const others = [0, 2, 3].map(index => top(before[index]))
  const height = top(next) - top(held)
  const section = (name: string) => header(name).closest<HTMLElement>('[data-sortable-key]')!
  const held1 = section(held)
  mouse('mousedown', header(held).querySelector('button')!, x, grabbed - 3)
  const move = async (y: number) => { mouse('mousemove', document, x + 25, y); await pause(30) }
  await move(grabbed) // Starts the drag, with the folder where it was.
  // It never leaves the pointer, wherever it goes.
  const nextHeight = section(next).getBoundingClientRect().height
  const swap = section(next).getBoundingClientRect().top + nextHeight / 2 - section(held).getBoundingClientRect().bottom
  for (const by of [8, 14, Math.floor(swap) - 2]) {
    await move(grabbed + by)
    assert(Math.abs(top(held) - box.top - by) < 1.5, `held ${by}px down: ${top(held) - box.top}`)
  }
  assert(document.documentElement.hasAttribute('data-dragging'), 'tooltips are off while held')
  assert(Math.abs(header(held).getBoundingClientRect().left - box.left) < 1, 'it does not move sideways')
  await pause(300)
  assert(Math.abs(top(next) - others[1]) < 1, 'nothing moves before its edge reaches the middle of the next')
  await move(grabbed + Math.ceil(swap) + 2)
  await pause(350)
  assert(Math.abs(top(next) - (others[1] - height)) < 1.5, `then the next makes room: ${top(next)} not ${others[1] - height}`)
  assert(Math.abs(top(held) - box.top - Math.ceil(swap) - 2) < 1.5, 'still under the pointer')
  if (location.search === '?look') return
  // Never out of the list.
  await move(grabbed + 2000)
  await pause(300)
  const list = () => held1.parentElement!.getBoundingClientRect()
  assert(held1.getBoundingClientRect().bottom <= list().bottom + 1, 'it stops at the end of the list')
  await move(grabbed - 2000)
  await pause(300)
  assert(Math.abs(held1.getBoundingClientRect().top - list().top) < 1.5, 'and at its start')
  // Let go off its place, it slides there.
  await move(grabbed + Math.ceil(swap) + 14)
  await pause(300)
  const let_go = top(held)
  mouse('mouseup', document, x, grabbed + Math.ceil(swap) + 14)
  await new Promise(resolve => requestAnimationFrame(() => resolve(0)))
  const leaving = top(held)
  assert(Math.abs(leaving - let_go) < 12, `no jump on letting go: ${let_go} to ${leaving}`)
  await pause(400)
  assert(names() === [first, next, held, before[3]].join() && saves === 1, `dropped: ${names()}, saved ${saves}`)
  assert(Math.abs(top(before[3]) - others[2]) < 1.5 && Math.abs(top(next) - (others[1] - height)) < 1.5, 'all in their places')
  // Let go where it was: back to it, and nothing saved.
  const rest = top(held)
  mouse('mousedown', header(held).querySelector('button')!, x, rest + 6); await move(rest + 9)
  mouse('mousemove', document, x, rest + 17); await pause(40)
  mouse('mousemove', document, x, rest + 21); await pause(40)
  assert(Math.abs(top(held) - rest - 12) < 1.5, 'held a little lower')
  mouse('mouseup', document, x, rest + 21)
  await new Promise(resolve => requestAnimationFrame(() => resolve(0)))
  assert(top(held) - rest > 2, 'it slides back rather than jumping')
  await pause(400)
  assert(Math.abs(top(held) - rest) < 1 && saves === 1, 'back in its place')
  assert(!document.documentElement.hasAttribute('data-dragging'), 'and back after')
  const dots = [...document.querySelectorAll('nav[aria-label=Machines] .sr-only')].map(item => item.textContent).join()
  assert(dots === 'Connecting…,Not connected', `a dot for each machine, none for Add: ${dots}`)
  const arrow = (name: string) => getComputedStyle([...document.querySelectorAll('button')].find(item => item.textContent!.startsWith(name))!.querySelector('svg.lucide')!).opacity
  assert(arrow('Closed') === '1' && arrow('Opened') === '0', `arrows: ${arrow('Closed')} closed, ${arrow('Opened')} open`)
  document.getElementById('results')!.textContent = 'PASS: a dragged folder stays under the pointer, others make room, and it slides into place'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
