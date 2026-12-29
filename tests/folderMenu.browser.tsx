// Serve with `bun run dev`, then open /tests/folderMenu.browser.html on a touch screen (or emulated touch).
// Holding a folder opens its menu; the touch that opened it neither folds the folder nor closes the menu.
import { createRoot } from 'react-dom/client'
import { Sidebar } from '../src/components/layout/Sidebar'
import { ContextMenuHost } from '../src/components/workspace/ContextMenuHost'
import type { ChatSession } from '../src/lib/api'
import '../src/index.css'

const noop = () => {}
const nothing = async () => {}
const calls: string[] = []
const chats = [{ name: 'a', display_name: 'First' }, { name: 'b', display_name: 'Second' }] as ChatSession[]
createRoot(document.getElementById('root')!).render(<div className="flex h-[700px] w-full bg-[var(--color-surface-page)]">
  <Sidebar chats={chats} activeChat="a" activeView="sessions" onSelect={noop} onNew={noop} onNewInProject={path => calls.push(`new in ${path}`)} onDelete={nothing}
    onDeleteProject={async names => { calls.push(`delete ${names.join()}`) }} onToggleHooks={nothing} onRename={nothing} onPin={nothing} onReorder={nothing}
    onAgents={noop} onConnections={noop} onSearch={noop} onSettings={noop} brandLabel="Nubols" identityLabel="Test" identityInitial="T" externalNavigation={[]} overShader={false} />
  <ContextMenuHost onShowFile={noop} />
</div>)

const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const button = () => document.querySelector<HTMLElement>('.sidebar-row:not(.session-row) button[aria-expanded]')!
const items = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
/** A finger on the folder's name, with the mouse events a browser sends after it. */
async function touch(ms: number) {
  const target = button(), box = target.getBoundingClientRect()
  const at = { bubbles: true, cancelable: true, clientX: box.left + 40, clientY: box.top + 10 }
  target.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerType: 'touch' }))
  await pause(ms)
  target.dispatchEvent(new PointerEvent('pointerup', { ...at, pointerType: 'touch' }))
  if (target.dispatchEvent(new MouseEvent('mousedown', at))) target.focus()
  target.dispatchEvent(new MouseEvent('mouseup', at))
  target.dispatchEvent(new MouseEvent('click', at))
  await pause(350)
}
async function run() {
  await pause(800)
  if (!matchMedia('(hover: none)').matches) throw new Error('needs a touch screen')
  if (!button()?.getBoundingClientRect().width) { document.querySelector<HTMLElement>('[aria-label*="sidebar" i],[aria-label*="navigation" i]')?.click(); await pause(600) }
  await touch(600)
  assert(items().map(item => item.textContent).join() === 'New session here,Reorder,Delete sessions', `the menu: ${items().map(item => item.textContent).join()}`)
  assert(button().ariaExpanded === 'true', 'the folder stays open')
  items()[0].click()
  await pause(300)
  assert(calls.join() === 'new in .' && items().length === 0, `a new session here: ${calls.join()}`)
  document.getElementById('results')!.textContent = 'PASS: holding a folder opens its menu, which stays open and works'
}
if (!location.search) void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
