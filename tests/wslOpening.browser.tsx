// A new chat in a WSL folder while WSL is still starting: the chat says so, and
// what is sent meanwhile waits, in order, until it is open.
import { createRoot } from 'react-dom/client'
import WorkspaceApp from '../src/components/workspace/WorkspaceApp'
import { NebulaBackground } from '../src/components/shader/NebulaBackground'
import { PROFILE_KEY } from '../src/lib/localProfile'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

const folder = '\\\\wsl.localhost\\Ubuntu\\home\\me\\app'
const mock = createMockRuntimeTransport()
/** What reached the runtime, in order. */
const sent: string[] = []
let open = () => {}
let fail = () => {}
let wsl = Promise.resolve()
const close = () => { wsl = new Promise((resolve, reject) => { open = resolve; fail = () => reject(new Error('stopped')) }); wsl.catch(() => {}) }
close()
const place = (body: object) => Response.json({ ...body, cwd: folder, workspace_root: folder, wsl: 'Ubuntu' })
const transport: RuntimeTransport = {
  ...mock,
  request: async (path, init) => {
    const method = init?.method ?? 'GET'
    if (path === '/runtime/capabilities') return Response.json({ host: { os: 'windows', distributions: ['Ubuntu'], mode: 'folder' }, features: {} })
    if (path.includes('wsl=')) { await wsl; return mock.request(path.split(/[?&]wsl=/)[0], init) }
    if (method === 'PUT' && path.endsWith('/cwd')) {
      try { await wsl } catch { return Response.json({ error: 'Cannot start Nubols in Ubuntu (WSL)' }, { status: 503 }) }
      return place({ name: path.split('/')[2] })
    }
    if (method === 'POST' && path.endsWith('/queue')) {
      await wsl
      sent.push(`queue ${(JSON.parse(String(init?.body)) as { message: string }).message}`)
      return Response.json({ ok: true, id: `q${sent.length}` })
    }
    return mock.request(path, init)
  },
  stream(path, options) {
    if (!options.init?.body) return mock.stream(path, options)
    let left = false
    void wsl.then(() => {
      sent.push(`send ${(JSON.parse(String(options.init!.body)) as { message: string }).message}`)
      setTimeout(() => {
        if (left) return
        const emit = options.onEvent as (event: unknown) => void
        emit({ type: 'user_accepted', message_index: 0, created_at_ms: 1, request_id: 'run' })
        emit({ type: 'text', content: 'Working on it' })
      }, 60)
    })
    return { cancel() { left = true } }
  },
}
const saved = new Map([[PROFILE_KEY, JSON.stringify({ workspace: folder, welcomeComplete: true })]])
const storage = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value) } }
createRoot(document.getElementById('root')!).render(<>
  <NebulaBackground />
  <WorkspaceApp transport={transport} environment="local" enableWelcome={false} profileStorage={storage} />
</>)

const pause = (ms = 150) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(`${label} (sent: ${JSON.stringify(sent)})`) }
const until = async (check: () => unknown, label: string) => {
  for (let i = 0; i < 80 && !check(); i++) await pause(50)
  assert(check(), label)
}
const shown = (element: Element) => element.getClientRects().length > 0
const box = () => [...document.querySelectorAll<HTMLTextAreaElement>('[data-composer] textarea')].filter(shown).at(-1)!
const notice = () => [...document.querySelectorAll('[role="status"]')].map(node => node.textContent).join(' ')
const queue = () => [...document.querySelectorAll('[aria-label="Queued"]')].map(node => node.textContent).join(' ')
const type = (text: string) => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box(), text)
  box().dispatchEvent(new Event('input', { bubbles: true }))
}
const say = async (text: string) => {
  type(text); await pause(60)
  document.querySelector<HTMLElement>('[aria-label="Send message"], [aria-label="Queue message"]')!.click()
  await pause(60)
}
const press = (label: string) => [...document.querySelectorAll<HTMLElement>('button, a')].find(node => (node.ariaLabel ?? node.textContent ?? '').trim() === label)!.click()
/** Lets the driver take a picture. */
const mark = async (name: string) => { document.title = name; await pause(400) }

async function run() {
  await until(() => box(), 'the message box is there')
  await until(() => notice().includes('Opening WSL…'), 'it says that WSL is opening')
  await mark('w-notice')

  await say('First')
  assert(box().value === '', 'the message left the box')
  await until(() => queue().includes('First'), 'it waits in sight')
  assert(queue().includes('sent when WSL is ready'), 'and says for what')
  await say('Second'); await say('Third')
  await until(() => queue().includes('Third'), 'more can wait')
  assert(sent.length === 0, 'nothing is sent yet')
  type('Still typing'); await pause()
  await mark('w-queue')
  // One is taken back into the box.
  const row = [...document.querySelectorAll('[aria-label="Queued"] button[aria-label="Edit"]')][1] as HTMLElement
  row.click(); await pause()
  assert(box().value === 'Still typing\nSecond' && !queue().includes('Second'), 'one can be taken back')
  open()
  await until(() => sent.length === 2, 'the rest goes once WSL is open')
  assert(sent.join() === 'send First,queue Third', 'in order')
  await until(() => !notice().includes('Opening'), 'the notice leaves')
  await until(() => !queue().includes('First'), 'the list too')
  assert(box().value === 'Still typing\nSecond', 'what was typed stays')
  type(''); await pause()

  // WSL fell asleep, and the user leaves before it is awake.
  close(); sent.length = 0
  press('New Session'); await pause(600)
  await say('Alone'); await until(() => queue().includes('Alone'), 'a sleeping WSL is waited for too')
  document.querySelector<HTMLElement>('[data-session-select]')!.click(); await pause(600)
  assert(!queue().includes('Alone'), 'another chat does not show it')
  const page = document.body.innerText
  open()
  await until(() => sent.join() === 'send Alone', 'it is sent all the same')
  await pause(400)
  assert(!document.querySelector('[data-message-id]')?.textContent?.includes('Alone') && page.length > 0, 'without leaving the chat on screen')

  // One message, still there: the chat opens with it.
  close(); sent.length = 0
  press('New Session'); await pause(600)
  await say('Here'); await pause(500); open()
  await until(() => [...document.querySelectorAll('[data-message-id]')].some(node => node.textContent?.includes('Here')), 'the chat opens with the message')
  assert(sent.join() === 'send Here', 'sent once')
  await mark('w-chat')

  // An open session: a second message must not overtake one still on its way.
  close(); sent.length = 0
  ;[...document.querySelectorAll<HTMLElement>('[data-session-select]')].find(node => node.textContent?.includes('Draft the release notes'))!.click(); await pause(600)
  await say('One'); await say('Two'); await say('Three')
  await until(() => queue().includes('Three'), 'those after it wait in sight')
  ;([...document.querySelectorAll('[aria-label="Queued"] button[aria-label="Edit"]')][0] as HTMLElement).click(); await pause()
  assert(box().value === 'Two', 'one can be taken back: ' + box().value)
  type(''); await pause()
  assert(sent.length === 0, 'none is sent')
  open()
  await until(() => sent.length === 2, 'they go')
  assert(sent.join() === 'send One,queue Three', 'in the order they were typed')

  // WSL cannot start.
  close(); sent.length = 0
  press('New Session'); await pause(600)
  await say('Lost one'); await say('Lost two'); await pause(400); type('and this')
  await pause(); fail()
  await until(() => box().value === 'Lost one\n\nLost two\n\nand this', 'after a failure everything is back in the box: ' + box().value)
  assert(document.body.innerText.includes('Cannot start Nubols in Ubuntu'), 'with the reason')
  assert(box().clientHeight >= box().scrollHeight, 'and the box shows all of it')
  await mark('w-failed')
  document.getElementById('results')!.textContent = 'PASS'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
