// Serve with `bun run dev`, then open /tests/attachmentRemove.browser.html.
// With a slow connection, a removed attachment goes at once and another can be
// added right away; its file is deleted in the background.
import { createRoot } from 'react-dom/client'
import WorkspaceApp from '../src/components/workspace/WorkspaceApp'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

localStorage.clear()
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII='
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const deleted: string[] = []
const uploaded: string[] = []
const mock = createMockRuntimeTransport('workspace')
const transport: RuntimeTransport = {
  ...mock,
  async request(path, init) {
    if (path.startsWith('/files/upload')) {
      const file = `/workspace/attachments/${uploaded.length + 1}-image.png`
      uploaded.push(file)
      return Response.json({ path: file })
    }
    if (path.startsWith('/files/attachment')) {
      deleted.push(decodeURIComponent(path))
      await pause(3000)
      return new Response(null, { status: 204 })
    }
    return mock.request(path, init)
  },
}
createRoot(document.getElementById('root')!).render(<WorkspaceApp transport={transport} initialChat="preview-design-system" />)

const assert = (condition: unknown, text: string) => { if (!condition) throw new Error(text) }
const until = async (condition: () => unknown, limit: number, text: string) => {
  const start = performance.now()
  while (!condition()) { if (performance.now() - start > limit) throw new Error(text); await pause(20) }
}
const box = () => document.querySelector('textarea')!
const removes = () => [...document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Remove "]')]
const paste = (name: string) => {
  const data = new DataTransfer()
  data.items.add(new File([Uint8Array.from(atob(PNG), c => c.charCodeAt(0))], name, { type: 'image/png' }))
  box().dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
}
async function run() {
  await until(box, 5000, 'no message box')
  await pause(500)
  paste('one.png')
  await until(() => removes().length === 1 && !removes()[0].disabled, 2000, 'the first image was not added')
  removes()[0].click()
  await until(() => !box().value.includes('[Image 1]'), 500, 'the removed image waited for its file to be deleted')
  paste('two.png')
  await until(() => uploaded.length === 2 && box().value.includes('[Image 2]'), 500, 'a new image waited for the old one')
  await until(() => removes().length === 1 && !removes()[0].disabled, 1000, 'the new image is not ready')
  assert(deleted.length === 1 && deleted[0].includes('/1-image.png'), `deleted: ${deleted}`)
  assert(!/attachments…/.test(document.body.textContent ?? ''), 'still says it is working')
}
run().then(() => 'PASS: a removed attachment never holds up the next', error => `FAIL: ${error.message}`)
  .then(text => { document.getElementById('results')!.textContent = text })
