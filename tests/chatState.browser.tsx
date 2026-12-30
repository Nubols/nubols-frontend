// Serve with `bun run dev`; open /tests/chatState.browser.html.
// The native title buttons can also be exercised with Tab, Enter and Space.
import { StrictMode, useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Sidebar } from '../src/components/layout/Sidebar'
import { SidebarLayout } from '../src/components/layout/SidebarLayout'
import { useChat } from '../src/hooks/useChat'
import { configureRuntimeTransport, type ChatSession, type Message, type RunInfo } from '../src/lib/api'
import '../src/index.css'

const noop = () => {}
const pause = (ms = 100) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const media = window.matchMedia('(max-width: 639px)')
const nativeMatchMedia = window.matchMedia.bind(window)
let mobile = false
const listeners = new Set<EventListenerOrEventListenerObject>()
window.matchMedia = query => query === media.media ? {
  ...media, media: query, get matches() { return mobile },
  addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => { listeners.add(listener) },
  removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => { listeners.delete(listener) },
} as MediaQueryList : query === '(hover: none)' ? {
  ...media, media: query, matches: true, addEventListener: noop, removeEventListener: noop,
} as MediaQueryList : nativeMatchMedia(query)
const breakpoint = (value: boolean) => {
  mobile = value
  const event = { matches: value } as MediaQueryListEvent
  for (const listener of listeners) if (typeof listener === 'function') listener(event)
}
let latest: ReturnType<typeof useChat>
let emit: (event: unknown) => void = noop
let history: Message[] = []
const run: RunInfo = { id: 'background', chat: 'recovery', source: 'cron', status: 'running', parent: null, label: '', input_prompt: '', input_options: [], started_at_ms: 1, updated_at_ms: 1, cancellable: true }
configureRuntimeTransport({
  request: async path => Response.json(path.startsWith('/chat/recovery?') || path === '/chat/recovery' ? { messages: history } : []),
  reconnectingStream: () => ({ cancel() {} }),
  stream: (path, options) => {
    if (path.endsWith('/events')) emit = options.onEvent as typeof emit
    else queueMicrotask(() => options.onCompleteStatus?.(204))
    return { cancel() {} }
  },
})
let selections = 0
let hooks = 0
let renamed = ''
const chats = [
  { name: 'title', display_name: 'Keyboard chat', agent: 'default' },
  { name: 'hooks', display_name: 'Hook chat', has_hooks: true },
  { name: 'running', display_name: 'Running chat', run },
] as ChatSession[]
export function App() {
  const [selectionCount, setSelectionCount] = useState(0)
  const [activeRun, setRun] = useState<RunInfo | null>(run)
  const chat = useChat('recovery', activeRun)
  useLayoutEffect(() => { latest = chat })
  return <><div className="flex h-[700px]">
    <SidebarLayout search={null} onSearchClosed={noop} sidebar={<Sidebar chats={chats} activeChat="title" activeView="sessions" onSelect={() => { selections++; setSelectionCount(selections) }} onNew={noop} onNewInProject={noop} onDelete={async () => {}} onDeleteProject={async () => {}} onToggleHooks={async () => { hooks++ }} onRename={async (_name, title) => { renamed = title }} onReorder={async () => {}} onAgents={noop} onConnections={noop} onSearch={noop} onSettings={noop} brandLabel="Nubols" identityLabel="Test" identityInitial="T" externalNavigation={[]} overShader={false} />}>{null}</SidebarLayout>
  </div><button id="end-run" onClick={() => setRun(null)}>End catalog run</button><button id="start-run" onClick={() => setRun(run)}>Start catalog run</button><output id="selections">{selectionCount}</output></>
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
async function check() {
  await pause(300)
  const title = button('Keyboard chat')
  assert(title?.tagName === 'BUTTON' && title.getAttribute('aria-current') === 'page', 'active chat has a named native button')
  assert(!title.querySelector('button'), 'title has no nested controls')
  title.click()
  assert(selections === 1, 'one title activation selects once')
  button('Stop hooks').click()
  assert(hooks === 1 && selections === 1, 'hook control does not select')
  button('Thinking').click()
  assert(selections === 2, 'run control selects exactly once')
  const row = title.closest('.session-row')!
  row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
  await pause()
  assert(selections === 2, 'context menu does not select')
  const rename = [...document.querySelectorAll<HTMLElement>('[role="menuitem"],button')].find(element => element.textContent?.trim() === 'Rename')!
  assert(rename, 'context menu preserves Rename')
  rename.click(); await pause()
  const input = row.querySelector<HTMLInputElement>('input')!
  assert(input && !row.querySelector('[data-session-select]'), 'rename replaces title button')
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  setValue.call(input, 'Renamed chat')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await pause()
  assert(renamed === 'Renamed chat' && selections === 2, 'rename commits without selecting')

  const heldTitle = button('Keyboard chat')
  heldTitle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: 20, clientY: 20 }))
  await pause(500)
  heldTitle.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }))
  heldTitle.click()
  assert(selections === 2, 'long press opens menu without also selecting')
  const reorder = [...document.querySelectorAll<HTMLElement>('[role="menuitem"],button')].find(element => element.textContent?.trim() === 'Reorder')!
  assert(reorder, 'long-press menu retains Reorder')
  reorder.click(); await pause()
  assert(button('Keyboard chat').disabled && button('Move Keyboard chat'), 'reorder exposes sibling drag grip and disables title')
  button('Keyboard chat').click()
  button('Move Keyboard chat').click()
  assert(selections === 2, 'disabled title and drag grip never select')
  const done = [...document.querySelectorAll<HTMLButtonElement>('button')].find(element => element.textContent?.trim() === 'Done')!
  done.click()
  await pause()

  button('Collapse sidebar').click(); await pause()
  breakpoint(true); await pause()
  assert(button('Open sidebar'), 'entering mobile closes sidebar')
  button('Open sidebar').click(); await pause()
  breakpoint(false); await pause()
  assert(button('Expand sidebar'), 'leaving mobile restores collapsed desktop preference')
  button('Expand sidebar').click(); await pause()
  breakpoint(true); await pause()
  breakpoint(false); await pause()
  assert(button('Collapse sidebar'), 'expanded desktop preference survives mobile round trip')

  // An incomplete background reply must be replaced, not protected as a completed live row.
  emit({ type: 'text', content: 'Partial reply' }); await pause()
  assert(latest.messages.some(message => message.streaming), 'fixture has a committed streaming row')
  history = [{ role: 'assistant', content: 'Saved complete reply', created_at_ms: 2 }]
  document.getElementById('end-run')!.click(); await pause(1750)
  assert(!latest.messages.some(message => message.streaming), 'missed end clears streaming')
  assert(JSON.stringify(latest.messages).includes('Saved complete reply') && !JSON.stringify(latest.messages).includes('Partial reply'), 'missed end takes saved transcript')

  document.getElementById('start-run')!.click(); await pause()
  emit({ type: 'text', content: 'Normally completed reply' }); await pause()
  history = [...history, { role: 'assistant', content: 'Normally completed reply', created_at_ms: 3 }]
  emit({ type: 'hook_end' }); await pause()
  const completed = latest.messages.at(-1)!
  document.getElementById('end-run')!.click(); await pause(1750)
  assert(latest.messages.some(message => message.id === completed.id), 'normal completion preserves live reply identity')
  document.getElementById('results')!.textContent = 'PASS: Strict Mode; native title/sibling controls; single selection; context rename; long-press suppression; disabled reorder title/sibling grip; desktop/mobile preferences; missed-end recovery and normal-end identity'
}
void check().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
