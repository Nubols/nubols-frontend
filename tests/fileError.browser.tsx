// Serve with `bun run dev`, then open /tests/fileError.browser.html.
// A file that cannot be shown says so once, in the middle of what the file
// list leaves free.
import { createRoot } from 'react-dom/client'
import { WorkspaceWorkbench } from '../src/components/workspace/Workbench'
import { configureRuntimeTransport } from '../src/lib/api'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import '../src/index.css'

const message = 'File is larger than the 2 MiB preview limit'
const mock = createMockRuntimeTransport('workspace')
configureRuntimeTransport({
  ...mock,
  request: async (path, init) => /^\/workspace\/file\b/.test(path)
    ? Response.json({ error: message }, { status: 413 }) : mock.request(path, init),
})
createRoot(document.getElementById('root')!).render(
  <div className="flex h-[600px] w-[800px]"><WorkspaceWorkbench view="files" active chatName="a" workspaceRoot="/workspace" onClose={() => {}} /></div>)

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const near = (a: number, b: number) => Math.abs(a - b) <= 1
async function run() {
  await pause(1500)
  // Open folders until a file shows.
  const rows = () => [...document.querySelectorAll<HTMLElement>('[role=treeitem]')]
  const press = (row: HTMLElement) => (row.querySelector<HTMLElement>('button, [data-file-path]') ?? row.firstElementChild as HTMLElement ?? row).click()
  const opened = new Set<string>()
  let file: HTMLElement | undefined
  while (!(file = rows().find(row => /\.\w+$/.test(row.textContent?.trim() ?? '')))) {
    const folder = rows().find(row => !opened.has(row.textContent ?? ''))
    if (!folder) throw new Error('no file in the list')
    opened.add(folder.textContent ?? '')
    press(folder)
    await pause(300)
  }
  press(file)
  await pause(600)
  const check = (label: string) => {
    const shown = [...document.querySelectorAll<HTMLElement>('p, div')].filter(item => !item.children.length && item.textContent === message)
    if (shown.length !== 1) throw new Error(`${label}: shown ${shown.length} times`)
    const text = shown[0].getBoundingClientRect()
    const area = shown[0].closest('[role=alert]')!.parentElement!.getBoundingClientRect()
    const list = document.querySelector('[aria-label="File explorer"]')!
    const right = list.getAttribute('aria-hidden') === 'true' ? area.right : list.getBoundingClientRect().left
    if (!near(text.top + text.bottom, area.top + area.bottom)) throw new Error(`${label}: not centered vertically`)
    if (!near((text.left + text.right) / 2, (area.left + right) / 2)) throw new Error(`${label}: not centered beside the list`)
  }
  check('list open')
  document.querySelector<HTMLElement>('[aria-label="Collapse file explorer"]')!.click()
  await pause(600)
  if (document.querySelector('[aria-label="File explorer"]')!.getAttribute('aria-hidden') !== 'true') throw new Error('the list did not close')
  check('list closed')
  document.getElementById('results')!.textContent = 'PASS: a file error shows once, centered'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
