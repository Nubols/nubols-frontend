// Serve with `bun run dev`, then open /tests/sessionDrag.browser.html.
// A dragged session stays under the pointer where it was grabbed, in its folder and into another one, and
// slides into its place when let go. Dragging in the field that renames it selects text instead.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Sidebar } from '../src/components/layout/Sidebar'
import { TooltipProvider } from '../src/components/ui/tooltip'
import type { ChatSession } from '../src/lib/api'
import type { SidebarOrder } from '../src/lib/projectGroups'
import '../src/index.css'

const noop = () => {}
const nothing = async () => {}
localStorage.clear()
const chat = (name: string, folder: string, parent?: string) => ({ name, display_name: name, cwd: `/p/${folder}`, workspace_root: '/p', ...(parent ? { parent_chat: parent, depth: 1, last_child: true } : {}) }) as unknown as ChatSession
const start = [chat('a1', 'alpha'), chat('a2', 'alpha'), chat('sub', 'alpha', 'a2'), chat('a3', 'alpha'), chat('b1', 'beta'), chat('b2', 'beta')]
let saves = 0
const moves: string[] = []
export function Page() {
  const [order, setOrder] = useState<SidebarOrder>()
  const [chats, setChats] = useState(start)
  return <TooltipProvider><div className="flex h-[900px] w-full bg-[var(--color-surface-page)]">
    <Sidebar chats={chats} activeChat="a1" activeView="sessions" onSelect={noop} onNew={noop} onNewInProject={noop} onDelete={nothing} onDeleteProject={nothing} onToggleHooks={nothing} onRename={nothing} onPin={nothing}
      order={order} onReorder={async next => { saves++; setOrder(next) }}
      onMove={async (name, path) => { moves.push(`${name} ${path}`); setChats(list => list.map(item => item.name === name ? { ...item, cwd: path } : item)) }}
      onAgents={noop} onConnections={noop} onSearch={noop} onSettings={noop} brandLabel="Nubols" identityLabel="Test" identityInitial="T" externalNavigation={[]} overShader={false} />
  </div></TooltipProvider>
}
createRoot(document.getElementById('root')!).render(<Page />)

const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const button = (name: string) => document.querySelector<HTMLElement>(`[data-session-select][aria-label="${name}"]`)!
const row = (name: string) => button(name).closest<HTMLElement>('.session-row')!
const top = (name: string) => row(name).getBoundingClientRect().top
const names = () => [...document.querySelectorAll<HTMLElement>('[data-session-select]')].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(item => item.getAttribute('aria-label')).join()
const mouse = (type: string, target: EventTarget, x: number, y: number) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: x, clientY: y }))
const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(0)))
const x = 90
const move = async (y: number) => { mouse('mousemove', document.body, x, y); await pause(40) }
const near = (value: number, wanted: number, label: string) => assert(Math.abs(value - wanted) < 1.5, `${label}: ${value}, not ${wanted}`)

async function run() {
  await pause(900)
  assert(names() === 'a1,a2,sub,a3,b1,b2', 'six sessions: ' + names())
  const from = top('a1'), size = top('a2') - from, grabbed = from + 9, a2 = top('a2')
  mouse('mousedown', button('a1'), x, grabbed - 3)
  await move(grabbed); assert(document.documentElement.hasAttribute('data-dragging'), 'held after 3px'); near(top('a1'), from, 'and it leaves from where it was')
  for (const by of [9, 16, Math.floor(size / 2) - 4]) { await move(grabbed + by); near(top('a1'), from + by, 'held') }
  await pause(250); near(top('a2'), a2, 'nothing makes room yet')
  // a2 has a subagent: both make room once past the last of them.
  await move(grabbed + size + 2); await pause(250); near(top('a2'), a2, 'nor over a subagent')
  await move(grabbed + size * 2 - 6); await pause(300)
  near(top('a2'), a2 - size, 'then the family makes room'); near(top('a1'), from + size * 2 - 6, 'still under the pointer')
  if (location.search === '?look') return
  mouse('mouseup', document, x, grabbed + size * 2 - 6)
  const leaving = top('a1'); await frame()
  assert(Math.abs(top('a1') - leaving) < 12, `no jump on letting go: ${leaving} to ${top('a1')}`)
  await pause(450)
  assert(names() === 'a2,sub,a1,a3,b1,b2' && saves === 1, `dropped: ${names()}, saved ${saves}`)
  near(top('a1'), from + size * 2, 'in its place')

  // Into the other folder, never leaving the pointer, whatever makes room.
  const second = top('a1') + 9, target = top('b1')
  mouse('mousedown', button('a1'), x, second - 3); await move(second)
  for (let y = second + 7; y < target + size * 0.8 + 9; y += 11) { await move(y); near(top('a1'), y - 9, 'held on its way to the other folder') }
  await pause(300)
  const end = target + size * 0.8 + 9
  await move(end); near(top('a1'), end - 9, 'held in the other folder')
  const shown = names()
  mouse('mouseup', document, x, end); await pause(500)
  assert(moves.length === 1 && moves[0].startsWith('a1 ') && moves[0].endsWith('beta'), 'moved to the other folder: ' + moves)
  assert(names() === shown, `where it showed: ${names()}, not ${shown}`)

  // Let go where it was: back to it.
  const rest = top('b2'), before = saves
  mouse('mousedown', button('b2'), x, rest + 12); await move(rest + 9); await move(rest + 2); await move(rest + 1)
  near(top('b2'), rest - 8, 'held a little higher')
  mouse('mouseup', document, x, rest + 1); await frame()
  assert(top('b2') < rest - 2, 'it slides back rather than jumping')
  await pause(450); near(top('b2'), rest, 'back in its place'); assert(saves === before, 'and nothing saved')

  // Renaming: dragging in the field selects its text.
  row('a3').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: top('a3') + 9 })); await pause(300)
  ;[...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent?.includes('Rename'))!.click(); await pause(300)
  const field = document.querySelector<HTMLInputElement>('[aria-label="Chat title"]')!
  const at = field.getBoundingClientRect()
  mouse('mousedown', field, at.left + 5, at.top + 5); mouse('mousemove', field, at.left + 40, at.top + 20); mouse('mousemove', field, at.left + 60, at.top + 40); await pause(60)
  assert(!document.documentElement.hasAttribute('data-dragging'), 'the row does not move while selecting in the field')
  near(field.getBoundingClientRect().top, at.top, 'and the field stays')
  mouse('mouseup', document, at.left + 60, at.top + 40)
  document.getElementById('results')!.textContent = 'PASS: a dragged session stays under the pointer, also into another folder, and renaming selects text'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}\n${names()} ${moves}` })
