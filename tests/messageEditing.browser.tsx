// Isolated browser regression fixture: no provider, native files or user sessions.
// Serve with `bun run dev`, then open /tests/messageEditing.browser.html.
import { createRoot } from 'react-dom/client'
import { useChat } from '../src/hooks/useChat'
import { MessageList } from '../src/components/chat/MessageList'
import { AttachmentPreview } from '../src/components/chat/AttachmentPreview'
import { configureRuntimeTransport, type Message } from '../src/lib/api'
import type { RuntimeTransport, RuntimeStreamOptions } from '../src/runtime/transport'
import '../src/index.css'

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII='
const sample = document.createElement('canvas')
sample.width = 640; sample.height = 360
const sampleContext = sample.getContext('2d')!
sampleContext.fillStyle = '#384b65'; sampleContext.fillRect(0, 0, 640, 360)
sampleContext.fillStyle = '#d4e1ee'; sampleContext.font = '24px sans-serif'; sampleContext.fillText('Native image: 640 × 360', 170, 185)
const imageUrl = sample.toDataURL('image/png')
const composerImage = new File([Uint8Array.from(atob(png), char => char.charCodeAt(0))], 'composer.png', { type: 'image/png' })
const original = 'Original [Image 1]\n\nAttached files:\n[Image 1]\t/workspace/original.png'
let history: Message[] = [
  { role: 'user', content: original, history_start_index: 0, history_end_index: 0, created_at_ms: 1, request_id: 'old' },
  { role: 'assistant', content: 'Original reply', history_start_index: 1, history_end_index: 1, created_at_ms: 2 },
]
const deleted: string[] = []
const created: string[] = []
const revoked: string[] = []
const createObjectURL = URL.createObjectURL.bind(URL)
const revokeObjectURL = URL.revokeObjectURL.bind(URL)
URL.createObjectURL = blob => { const url = createObjectURL(blob); created.push(url); return url }
URL.revokeObjectURL = url => { revoked.push(url); revokeObjectURL(url) }
const bodies: Record<string, unknown>[] = []
let reject = false
let upload = 0
let forks = 0
let captionClicks = 0
const transport: RuntimeTransport = {
  async request(path, init) {
    if (path.includes('/images')) {
      const content = JSON.parse(String(init?.body)).content as string
      const labels = [...content.matchAll(/(\[Image \d+\])\t/g)].map(match => ({ label: match[1], url: imageUrl }))
      return Response.json({ images: labels })
    }
    if (path.startsWith('/files/upload')) return Response.json({ path: `/workspace/pasted-${++upload}.png` })
    if (init?.method === 'DELETE') { deleted.push(path); return Response.json({}) }
    if (path === '/chat/review' || path.startsWith('/chat/review?')) return Response.json({ messages: history })
    return Response.json({})
  },
  stream<T>(path: string, options: RuntimeStreamOptions<T>) {
    let cancelled = false
    if (!options.init?.body) return { cancel() {} }
    if (path.endsWith('/stream')) { queueMicrotask(() => options.onCompleteStatus?.(204)); return { cancel() {} } }
    const body = JSON.parse(String(options.init?.body))
    bodies.push(body)
    setTimeout(() => {
      if (cancelled) return
      if (reject) {
        history = [...history.slice(0, 2), { role: 'assistant', content: '', tool_calls: [{ name: 'read_file', args: { path: 'fixture' }, result: {} }], history_start_index: 2, history_end_index: 2 }]
        options.onEvent({ type: 'error', message: 'Cannot edit a message after a tool has been called' } as T)
      } else {
        history = [
          { role: 'user', content: body.message, history_start_index: 0, history_end_index: 0, created_at_ms: 3, request_id: 'new' },
          { role: 'assistant', content: 'Replacement reply', history_start_index: 1, history_end_index: 1, created_at_ms: 4 },
        ]
        options.onEvent({ type: 'user_accepted', message_index: 0, created_at_ms: 3, request_id: 'new' } as T)
        options.onEvent({ type: 'text', content: 'Replacement reply' } as T)
      }
      options.onDone?.()
    }, 30)
    return { cancel() { cancelled = true } }
  },
  reconnectingStream() { return { cancel() {} } },
}
configureRuntimeTransport(transport)
export function App() {
  const { messages, send } = useChat('review', null)
  return <><header data-runtime-window-chrome style={{ position: 'fixed', top: 0, left: 0, zIndex: 130 }}><button style={{ pointerEvents: 'auto' }} onClick={() => captionClicks++}>Test window chrome</button></header><main data-scroll-viewport className="mx-auto max-w-3xl p-8"><MessageList messages={messages} chatName="review" cwd="/workspace" onFork={async () => { forks++ }} onEdit={async (message, content) => {
    await send(content, undefined, undefined, undefined, undefined, undefined,
      message.blocks.filter(block => block.type === 'text').map(block => block.content).join(''),
      { index: message.historyStartIndex!, createdAtMs: message.createdAtMs, requestId: message.requestId })
  }} /><section aria-label="Composer attachment"><AttachmentPreview file={composerImage} disabled={false} onRemove={() => {}} /></section></main></>
}
createRoot(document.getElementById('root')!).render(<App />)
const pause = () => new Promise(resolve => setTimeout(resolve, 100))
const assert = (condition: unknown, text: string) => { if (!condition) throw new Error(text) }
const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const clickText = (text: string) => [...document.querySelectorAll('button')].find(button => button.textContent === text)!.click()
const closePreview = async () => {
  document.querySelector<HTMLElement>('[data-image-preview-backdrop]')!.click()
  const deadline = Date.now() + 2000
  while (document.querySelector('[role="dialog"]') && Date.now() < deadline) await pause()
  assert(!document.querySelector('[role="dialog"]'), 'outside click closes viewer')
}
async function paste() {
  const data = new DataTransfer()
  const bytes = Uint8Array.from(atob(png), char => char.charCodeAt(0))
  data.items.add(new File([bytes], 'pasted.png', { type: 'image/png' }))
  document.querySelector('textarea')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  await pause()
}
async function run() {
  await pause(); await pause()
  assert(button('Edit message'), 'latest user editable')
  button('Expand [Image 1]').click(); await pause()
  assert(document.querySelector('[role="dialog"] img'), 'sent image opens viewer')
  const caption = document.querySelector<HTMLButtonElement>('[data-runtime-window-chrome] button')!
  const captionRect = caption.getBoundingClientRect()
  assert(document.elementFromPoint(captionRect.left + 2, captionRect.top + 2) === caption, 'host chrome receives pointer input above image overlay')
  caption.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' })); caption.click(); await pause()
  assert(captionClicks === 1 && document.querySelector('[role="dialog"]'), 'window chrome remains interactive without closing preview')
  assert(!button('Close dialog'), 'viewer has no close button')
  const expanded = document.querySelector<HTMLImageElement>('[role="dialog"] img')!
  assert(expanded.getBoundingClientRect().width <= expanded.naturalWidth, 'image never exceeds its native size')
  assert(getComputedStyle(document.querySelector('[role="dialog"]')!).backgroundColor === 'rgba(0, 0, 0, 0)', 'viewer has no panel background')
  await closePreview()
  button('Expand composer.png').click(); await pause()
  assert(document.querySelector('[role="dialog"] img'), 'composer image opens viewer')
  await closePreview()
  const fork = button('Fork chat from this message')
  assert(fork && !fork.disabled, 'saved assistant fork available')
  fork.click(); await pause(); assert(forks === 1, 'clicked assistant passed to fork')
  const thumb = document.querySelector('img')!
  assert(thumb && thumb.parentElement!.classList.contains('size-20'), 'sent image thumbnail is 80px')
  button('Edit message').click(); await pause()
  button('Expand [Image 1]').click(); await pause()
  assert(document.querySelector('[role="dialog"] img'), 'editor image opens viewer')
  await closePreview()
  const input = document.querySelector('textarea')!
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  const originalText = input.value
  const initialHeight = input.clientHeight
  setValue.call(input, originalText + '\n' + 'More text\n'.repeat(12)); input.dispatchEvent(new Event('input', { bubbles: true })); await pause()
  assert(input.clientHeight > initialHeight && getComputedStyle(input).resize === 'none', 'editor grows without resize handle')
  setValue.call(input, originalText); input.dispatchEvent(new Event('input', { bubbles: true })); await pause()
  assert(input.clientHeight === initialHeight, 'editor shrinks after removing text')
  const add = button('Add images').getBoundingClientRect()
  assert(add.width === add.height, 'add-image button remains square')
  const revokedBeforeEditing = revoked.length
  button('Remove original.png').click(); await pause()
  assert(revoked.length === revokedBeforeEditing, 'removing original image does not revoke an externally owned URL')
  await paste()
  const submittedPreview = created.at(-1)!
  assert(!revoked.includes(submittedPreview), 'new image retains its preview while editing')
  clickText('Send'); await pause(); await pause()
  assert(bodies[0].replace_last_user === original && bodies[0].replace_last_user_index === 0 && bodies[0].replace_last_user_request_id === 'old', 'edit has exact original identity')
  assert(String(bodies[0].message).includes('[Image 2]\t/workspace/pasted-1.png'), 'pasted replacement image sent')
  assert(!String(bodies[0].message).includes('original.png'), 'removed image excluded')
  assert(deleted.length === 0, 'successful submission and removal of original do not delete saved files')
  assert(!document.querySelector('textarea') && document.body.textContent?.includes('Replacement reply'), 'ACK closes editor and replaces assistant')
  assert(revoked.filter(url => url === submittedPreview).length === 1, 'successful submission revokes editor preview exactly once without deleting saved file')
  // Rejection after a tool starts must preserve the draft and its owned file.
  button('Edit message').click(); await pause(); await paste()
  const cancelledPreview = created.at(-1)!
  reject = true
  clickText('Send'); await pause(); await pause()
  assert(document.querySelector('textarea'), 'rejected edit stays mounted')
  assert(document.body.textContent?.includes('Cannot edit'), 'backend error displayed')
  const send = [...document.querySelectorAll('button')].find(button => button.textContent === 'Send')!
  assert(send.disabled, 'tool call disables further editing')
  assert(deleted.length === 0, 'rejection retains new draft image')
  assert(!revoked.includes(cancelledPreview), 'rejection retains live draft preview')
  clickText('Cancel'); await pause()
  assert(revoked.filter(url => url === cancelledPreview).length === 1, 'cancel revokes owned draft preview exactly once')
  assert(!revoked.includes(imageUrl), 'editor never revokes runtime-owned original images')
  assert(deleted.length === 1 && deleted[0].includes('pasted-2.png'), 'cancel cleans only newly uploaded draft image')
  assert(!button('Edit message'), 'tool-started user is not editable')
  document.getElementById('results')!.textContent = 'PASS: image viewers in chat/composer/editor; growing editor; square image button; assistant fork; edit ACK ownership; tool race rejection; draft cleanup'
}
if (!new URLSearchParams(location.search).has('manual')) void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
