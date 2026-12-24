// A chat with an unread reply has a dot where the spinner goes, until it is opened.
import { createRoot } from 'react-dom/client'
import RuntimeWorkspace from '../src/components/workspace/WorkspaceApp'
import { createMockRuntimePreview } from '../src/runtime/mockRuntime'
import '../src/index.css'

const base = createMockRuntimePreview('workspace').transport
const read: string[] = []
const transport: typeof base = {
  ...base,
  request(path, init) {
    if (path.endsWith('/read')) read.push(path)
    return base.request(path, init)
  },
}
createRoot(document.getElementById('root')!).render(<div style={{ height: 600 }}><RuntimeWorkspace transport={transport} /></div>)

const pause = (ms = 500) => new Promise(resolve => setTimeout(resolve, ms))
const dots = () => document.querySelectorAll<HTMLElement>('.unread-dot')
const row = (name: string) => [...document.querySelectorAll<HTMLElement>('.session-row')].find(item => item.textContent?.includes(name))!

async function run() {
  for (let i = 0; i < 40 && dots().length === 0; i++) await pause(100)
  await pause()
  const failures: string[] = []
  const check = (ok: boolean, label: string) => { if (!ok) failures.push(label) }
  const unread = row('Document the Runtime API')
  check(dots().length === 1 && unread.contains(dots()[0]), `one dot, on the unread chat (${dots().length})`)
  const slot = unread.querySelector('.sidebar-icon-slot')!.getBoundingClientRect()
  const dot = dots()[0].getBoundingClientRect()
  check(Math.abs(slot.left + slot.width / 2 - dot.left - dot.width / 2) < 1 && Math.abs(slot.top + slot.height / 2 - dot.top - dot.height / 2) < 1, 'the dot is centred in the icon column')
  check(read.length === 0, 'nothing is read before it is opened')
  unread.click()
  await pause()
  check(dots().length === 0, 'opening the chat removes the dot')
  check(read.length === 1 && read[0].includes('preview-runtime-api'), `the runtime is told once (${read.join(', ')})`)
  row('Draft the release notes').click()
  await pause()
  check(dots().length === 0, 'the dot stays away after leaving the chat')
  document.getElementById('results')!.textContent = failures.length ? `FAIL: ${failures.join('; ')}` : 'PASS: unread chats show a dot until opened'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error}` })
