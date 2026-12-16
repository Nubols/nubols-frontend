// Serve with `bun run dev`, then open /tests/editorResources.browser.html.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { UserMessageEditor } from '../src/components/chat/UserMessageContent'
import { configureRuntimeTransport } from '../src/lib/api'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII='
const originalUrl = `data:image/png;base64,${png}`
const created: string[] = []
const revoked: string[] = []
const deleted: string[] = []
const create = URL.createObjectURL.bind(URL)
const revoke = URL.revokeObjectURL.bind(URL)
URL.createObjectURL = blob => { const url = create(blob); created.push(url); return url }
URL.revokeObjectURL = url => { revoked.push(url); revoke(url) }
let upload = 0
configureRuntimeTransport({
  async request(path, init) {
    if (path.endsWith('/images')) return Response.json({ images: [{ label: '[Image 1]', url: originalUrl }] })
    if (path.startsWith('/files/upload')) return Response.json({ path: `/workspace/added-${++upload}.png` })
    if (init?.method === 'DELETE') { deleted.push(path); return new Response(null, { status: 204 }) }
    return Response.json({})
  },
  stream: () => ({ cancel() {} }),
  reconnectingStream: () => ({ cancel() {} }),
} satisfies RuntimeTransport)

const root = createRoot(document.getElementById('root')!)
root.render(<StrictMode><UserMessageEditor chat="resources" cwd="/workspace" allowed
  content={'Original [Image 1]\n\nAttached files:\n[Image 1]\t/workspace/original.png'}
  onSubmit={async () => { throw new Error('not submitted by this fixture') }} onCancel={() => root.unmount()} /></StrictMode>)
const assert = (condition: unknown, text: string) => { if (!condition) throw new Error(text) }
const pause = () => new Promise(resolve => setTimeout(resolve, 100))
const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
async function paste() {
  const data = new DataTransfer()
  data.items.add(new File([Uint8Array.from(atob(png), char => char.charCodeAt(0))], 'added.png', { type: 'image/png' }))
  document.querySelector('textarea')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  await pause()
}
async function run() {
  await pause(); await pause()
  button('Remove original.png').click(); await pause()
  assert(revoked.length === 0 && deleted.length === 0, 'removing saved image releases no editor-owned resources')
  await paste()
  assert(created.length === 1, 'pasted image allocates one owned preview')
  button('Remove added.png').click(); await pause()
  assert(revoked.length === 1 && revoked[0] === created[0], 'remove immediately revokes its owned preview')
  assert(deleted.length === 1 && deleted[0].includes('added-1.png'), 'remove deletes its owned uploaded file')
  await paste()
  // Deleting an image token uses the same attachment removal path.
  const textarea = document.querySelector('textarea')!
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, 'Only text')
  textarea.dispatchEvent(new Event('input', { bubbles: true })); await pause()
  assert(revoked.length === 2 && revoked[1] === created[1], 'token removal immediately revokes its owned preview')
  await paste()
  assert(created.length === 3 && revoked.length === 2, 'retained image keeps its URL until editor closes')
  const cancel = [...document.querySelectorAll('button')].find(button => button.textContent === 'Cancel')!
  cancel.click(); await pause()
  assert(revoked.length === 3 && created.every(url => revoked.filter(value => value === url).length === 1), 'unmount revokes remaining preview without revoking removed previews twice')
  assert(deleted.length === 3 && deleted[2].includes('added-3.png'), 'cancel deletes remaining owned upload')
  assert(!revoked.includes(originalUrl), 'editor never revokes original runtime image URL')
  document.getElementById('results')!.textContent = 'PASS: saved images untouched; button/token removal release previews immediately; unmount releases remaining preview exactly once'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` }).finally(() => {
  URL.createObjectURL = create
  URL.revokeObjectURL = revoke
})
