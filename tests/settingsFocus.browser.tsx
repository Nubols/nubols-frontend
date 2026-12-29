// Serve with `bun run dev`, then open /tests/settingsFocus.browser.html.
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import WorkspaceApp from '../src/components/workspace/WorkspaceApp'
import { Popover, PopoverContent, PopoverTrigger } from '../src/components/ui/popover'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import '../src/index.css'

const transport = createMockRuntimeTransport()
export function App() {
  const [version, setVersion] = useState(0)
  return <>
    <button id="open-settings" onClick={() => setVersion(current => current + 1)}>Open settings</button>
    {version > 0 && <WorkspaceApp key={version} transport={transport} initialSettingsSection="focus-test"
      additionalSettingsSections={[{ id: 'focus-test', label: 'Focus test', group: 'Test', icon: null, content: <>
        <label>Test field<input id="settings-field" /></label>
        <Popover><PopoverTrigger asChild><button id="nested-trigger">Nested selector</button></PopoverTrigger>
          <PopoverContent><button id="nested-option">Nested option</button></PopoverContent>
        </Popover>
      </> }]} />}
  </>
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
const pause = () => new Promise(resolve => setTimeout(resolve, 350))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const waitFor = async (condition: () => unknown, label: string) => {
  for (let attempt = 0; attempt < 20; attempt++) {
    if (condition()) return
    await pause()
  }
  assert(condition(), label)
}
const dialog = () => document.querySelector('[role="dialog"][aria-modal="true"]')
const escape = () => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
async function run() {
  await pause()
  const opener = document.getElementById('open-settings')!
  const open = async () => { opener.focus(); opener.click(); await pause() }
  await open()
  assert(dialog()?.contains(document.activeElement), 'settings takes initial focus')
  assert(document.querySelectorAll('[role="dialog"][aria-modal="true"]').length === 1, 'one modal owns settings semantics')
  opener.focus()
  assert(dialog()?.contains(document.activeElement), 'background cannot receive focus')
  document.getElementById('nested-trigger')!.click()
  await pause()
  assert(document.getElementById('nested-option'), 'nested selector opens')
  escape(); await pause()
  assert(!document.getElementById('nested-option') && dialog(), 'Escape closes the nested selector before settings')
  escape(); await pause()
  await waitFor(() => !dialog() && document.activeElement === opener, 'Escape closes settings and restores opener focus')
  await open()
  document.querySelector<HTMLButtonElement>('[aria-label="Close settings"]')!.click()
  await pause()
  await waitFor(() => !dialog() && document.activeElement === opener, 'close button restores opener focus')
  const identity = [...document.querySelectorAll('button')].find(button => button.textContent?.includes('Local workspace'))!
  identity.focus(); identity.click(); await pause()
  const settingsItem = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent === 'Settings')!
  settingsItem.focus(); settingsItem.click(); await pause()
  assert(dialog()?.contains(document.activeElement), 'opening from the account popover moves focus into settings')
  escape(); await pause()
  await waitFor(() => !dialog() && document.activeElement === identity, 'closing returns focus to the persistent account trigger, not its removed menu item')
  assert(!document.querySelector('[data-window-drag-strip]'), 'a browser has no window to drag')
  const chrome = document.createElement('header')
  chrome.setAttribute('data-runtime-window-chrome', '')
  chrome.innerHTML = '<button id="minimize" style="position:fixed;right:0;top:0;z-index:130;pointer-events:auto">Minimize</button>'
  document.body.append(chrome)
  await open()
  const press = async (target: Element) => {
    for (const type of ['pointerdown', 'pointerup']) target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'mouse' }))
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    await pause()
  }
  await press(document.getElementById('minimize')!)
  assert(dialog(), "the window's buttons leave settings open")
  const strip = document.elementFromPoint(innerWidth / 2, 5)
  assert(strip?.hasAttribute('data-tauri-drag-region'), 'the window can be dragged above settings: ' + strip?.outerHTML.slice(0, 120))
  await press(strip!)
  assert(dialog(), 'dragging leaves settings open')
  await press(dialog()!.parentElement!)
  await waitFor(() => !dialog(), 'the backdrop still closes settings')
  document.getElementById('results')!.textContent = 'PASS: settings focus containment, nested Escape, dismissal and focus restoration under Strict Mode'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
