// Serve with `bun run dev`, then open /tests/fileMenu.browser.html.
// The app's own right-click menu on files and text, renaming, showing a file in
// the list, pictures in replies and the panel, and a model whose server is off.
import { createRoot } from 'react-dom/client'
import WorkspaceApp from '../src/components/workspace/WorkspaceApp'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import { configureRuntimeHostServices } from '../src/runtime/hostServices'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

localStorage.clear()
const CHAT = 'preview-design-system'
const PICTURE = 'nubols-frontend/docs/screenshots/6663300542600011-IMG_1211.png'
// Named from the chat's folder, as commands there would.
const NAMED = 'docs/screenshots/6663300542600011-IMG_1211.png'
const reply = `The phone screenshot is \`${NAMED}\` and the layout is in [the sidebar](src/components/layout/Sidebar.tsx). A missing one: \`docs/none.png\`.`
let copied = ''
const revealed: string[] = []
const saved: string[] = []
Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { copied = text } } })
const native = !location.search.includes('web')
configureRuntimeHostServices({
  replaceContextMenu: native, readClipboardText: async () => 'pasted text', fileManagerName: 'File Explorer',
  revealFile: native ? async path => { revealed.push(path) } : undefined,
  saveFile: async (name, blob) => { saved.push(`${name}:${blob.size > 0}`) },
})
const mock = createMockRuntimeTransport('workspace')
const transport: RuntimeTransport = {
  ...mock,
  async request(path, init) {
    const response = await mock.request(path, init)
    if (/^\/models/.test(path)) {
      const body = await response.json()
      return Response.json({ ...body, default_model: 'ollama/qwen3:8b', providers: [...(body.providers ?? []), { id: 'ollama', display_name: 'Ollama', configured: false }] })
    }
    if (path === '/agents') {
      const body = await response.json()
      return Response.json({ ...body, default: { ...body.default, model: 'ollama/qwen3:8b' } })
    }
    if (path.startsWith(`/chat/${CHAT}`) && (init?.method ?? 'GET') === 'GET' && !/^\/chat\/[^/?]+\//.test(path)) {
      const body = await response.json()
      if (Array.isArray(body.messages)) body.messages.push({ role: 'user', content: 'Where is it?', history_start_index: 900, history_end_index: 900 }, { role: 'assistant', content: reply, tool_calls: [{ id: 'read-picture', name: 'read_file', args: { path: NAMED }, result: { content: '…' } }], history_start_index: 901, history_end_index: 901 })
      return Response.json(body)
    }
    return response
  },
}
createRoot(document.getElementById('root')!).render(<WorkspaceApp transport={transport} initialChat={location.search.includes('new') ? null : CHAT} />)

const pause = (ms = 350) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const until = async (find: () => unknown, label: string) => { for (let i = 0; i < 40; i++) { if (find()) return; await pause(100) } throw new Error(label) }
const menu = () => document.querySelector<HTMLElement>('[data-context-menu][data-state=open]')
const labels = () => [...menu()?.querySelectorAll('[role=menuitem]') ?? []].map(item => item.textContent)
const rightClick = async (target: Element | null | undefined, label: string) => {
  assert(target, `nothing to right-click: ${label}`)
  const box = target!.getBoundingClientRect()
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 5, clientY: box.top + 5 })
  target!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 2 }))
  target!.dispatchEvent(event)
  await pause()
  return event
}
const choose = async (label: string) => {
  const item = [...menu()?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? []].find(found => found.textContent === label)
  assert(item, `no "${label}" in ${labels().join(', ')}`)
  item!.click()
  await pause()
}
const type = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const row = (path: string) => document.querySelector(`[data-file-listed][data-file-path="${path}"]`)
async function run() {
  // The reply's picture, like one the user sent; nothing for the missing one.
  await until(() => document.querySelector('[data-reply-images] img'), 'the picture a reply names shows')
  assert(document.querySelectorAll('[data-reply-images] img').length === 1, 'only pictures that exist show')

  await rightClick(document.querySelector(`code[data-file-path="${PICTURE}"]`), 'the name in the reply')
  assert(labels().join() === 'Copy relative path,Copy full path,Copy image,Rename,Show in Files,Show in File Explorer', `the file menu: ${labels()}`)
  await choose('Copy relative path')
  assert(copied === NAMED && !menu(), `copies the relative path: ${copied}`)
  await rightClick(document.querySelector(`code[data-file-path="${PICTURE}"]`), 'again')
  await choose('Copy full path')
  assert(copied.startsWith('/') && copied.endsWith(PICTURE), `copies the full path: ${copied}`)
  await rightClick(document.querySelector('[data-reply-images] button'), 'the picture')
  await choose('Show in File Explorer')
  assert(revealed[0] === copied, `shows it in the native file manager: ${revealed}`)
  await rightClick(document.querySelector('code[data-file-path$="none.png"]'), 'the missing file')
  await until(() => labels().includes('File not found'), 'says when a file is not there')
  assert(!labels().includes('Rename'), 'and offers nothing to do with it')

  // Shown in the list: every folder above it opens.
  await rightClick(document.querySelector(`code[data-file-path="${PICTURE}"]`), 'to show it')
  await choose('Show in Files')
  await until(() => row(PICTURE), 'the list opens at the file')
  await until(() => document.querySelector('main img[alt$="IMG_1211.png"]'), 'the panel shows the picture')
  assert(getComputedStyle(row(PICTURE)!).cursor === 'pointer' && getComputedStyle(row(PICTURE)!).userSelect === 'none', 'rows are pointers without selectable text')

  // Renaming keeps the tab and the list on the file.
  await rightClick(row(PICTURE), 'the row')
  assert(!labels().includes('Show in Files'), 'already in the list')
  await choose('Rename')
  await until(() => document.querySelector('[data-context-menu] input'), 'asks for the name')
  const input = document.querySelector<HTMLInputElement>('[data-context-menu] input')!
  await until(() => document.activeElement === input, 'the name has the focus')
  assert(input.value.slice(input.selectionStart!, input.selectionEnd!) === '6663300542600011-IMG_1211', 'the name without its extension is selected')
  type(input, '6682057174194523-IMG_1215-sidebar-cut-off.png')
  input.form!.requestSubmit()
  await until(() => menu()?.querySelector('[role=alert]')?.textContent?.includes('already exists'), 'a taken name is refused')
  type(input, 'phone.png')
  input.form!.requestSubmit()
  const renamed = PICTURE.replace(/[^/]+$/, 'phone.png')
  await until(() => row(renamed) && !row(PICTURE), 'the list has the new name')
  await until(() => document.querySelector('[role=tab][aria-selected=true]')?.textContent === 'phone.png', 'and so does its tab')
  await until(() => document.querySelector('main img[alt="phone.png"]'), 'the picture still shows')
  await rightClick(document.querySelector('[role=tab][aria-selected=true]'), 'the tab')
  assert(labels().includes('Rename') && labels().includes('Show in Files'), `tabs have the file menu: ${labels()}`)

  // Holding a file on a phone.
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await until(() => !menu(), 'Escape closes the menu')
  const box = row(renamed)!.getBoundingClientRect()
  row(renamed)!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: box.left + 9, clientY: box.top + 9 }))
  await pause(650)
  assert(labels().includes('Rename'), 'holding a file opens its menu')
  row(renamed)!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }))
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await pause()

  // The file a "Read file" row names: hover underlines it, right-click has the
  // file menu, a click opens it on the right and leaves the row folded.
  const name = document.querySelector<HTMLElement>('button[aria-expanded] span[data-file-mention]')
  await rightClick(name, 'the file that was read')
  assert(labels().includes('Copy relative path'), `a read file has the file menu: ${labels()}`)
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await until(() => !menu(), 'Escape closes the menu')
  document.querySelector<HTMLElement>('button[aria-label="Close workspace tools"]')?.click()
  await pause()
  name!.click()
  await until(() => document.querySelector('[role=tab][aria-selected=true]')?.textContent?.includes('IMG_1211'), 'a click opens the read file')
  assert(name!.closest('button')!.getAttribute('aria-expanded') === 'false', 'the row stays folded')
  name!.closest('button')!.click()
  await pause()
  assert(name!.closest('button')!.getAttribute('aria-expanded') === 'true', 'the rest of the row unfolds it')

  // Text fields: cut, copy and paste as typed.
  const composer = document.querySelector<HTMLElement>('textarea, [contenteditable=true]')!
  composer.focus()
  const event = await rightClick(composer, 'the composer')
  assert(event.defaultPrevented && labels().join() === 'Cut,Copy,Paste,Select all', `fields have an editing menu: ${labels()}`)
  await choose('Paste')
  const text = () => composer instanceof HTMLTextAreaElement ? composer.value : composer.textContent
  await until(() => text()?.includes('pasted text'), `Paste types the clipboard's text: ${text()}`)
  const blank = await rightClick(document.querySelector('[data-runtime-layout]'), 'an empty place')
  assert(blank.defaultPrevented && !menu(), 'an empty place shows no default menu')

  document.getElementById('results')!.textContent = 'PASS: file menu'
}
if (location.search.includes('look')) { /* for screenshots */ }
else if (!location.search.includes('new')) void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
else void (async () => {
  await until(() => document.querySelector('button[aria-label^="Model and reasoning: ollama/qwen3:8b"][aria-label*="Ollama is not running"]'), 'the model stays, marked as unavailable')
  document.querySelector<HTMLElement>('button[aria-label^="Model and reasoning"]')!.click()
  await until(() => document.querySelector('[role=option][disabled] [aria-label="Ollama source"]'), 'its row has the icon of its provider')
  document.getElementById('results')!.textContent = 'PASS: unavailable model'
})().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
