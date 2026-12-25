// Serve with `bun run dev`, then open /tests/systemPrompt.browser.html (?w=390 for a phone).
// The system prompt panel lists what the model is sent: each piece opens to
// its own text, numbered from 1.
import { createRoot } from 'react-dom/client'
import { WorkspaceWorkbench } from '../src/components/workspace/Workbench'
import { configureRuntimeTransport } from '../src/lib/api'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import '../src/index.css'

const long = Array.from({ length: 120 }, (_, index) => `Line ${index + 1} of the instructions.`).join('\n')
const parts = [
  { kind: 'instructions', name: 'Nubols', path: '', text: long },
  { kind: 'session', name: 'Session', path: '', text: '## Working directory\n\n/workspace' },
  { kind: 'skills', name: 'Skills', path: '', text: '## Available Skills\n\n- **pdf**: Reads PDFs\n' },
  { kind: 'project', name: 'AGENTS.md', path: '/workspace/AGENTS.md', text: '## Instructions from /workspace/AGENTS.md\n\nOuter rules' },
  { kind: 'project', name: 'AGENTS.md', path: '/workspace/a/rather/long/folder/name/for/a/project/AGENTS.md', text: 'Inner rules' },
  { kind: 'agent', name: 'freehand', path: '/home/me/.nubols/agents/freehand.md', text: 'Your only tools are bash, terminal and web' },
]
const tools = [{ name: 'bash', description: 'Run a shell command.\nMore.', parameters: { type: 'object' } }, { name: 'web_fetch', description: 'Read a web page.' }]
const mock = createMockRuntimeTransport('workspace')
configureRuntimeTransport({
  ...mock,
  request: async (path, init) => {
    if (!/system-prompt$/.test(path)) return mock.request(path, init)
    return Response.json({ chat: 'a', system_prompt: 'old line 1\nold line 2', tools, ...(path.includes('/old/') ? {} : { parts }) })
  },
})
const width = Number(new URLSearchParams(location.search).get('w')) || 520
const root = createRoot(document.getElementById('root')!)
const show = (chat: string) => root.render(
  <div className="flex h-[640px]" style={{ width }}><WorkspaceWorkbench view="system-prompt" active chatName={chat} workspaceRoot="/workspace" onClose={() => {}} /></div>)

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-prompt-section]')]
const button = (row: HTMLElement) => row.querySelector<HTMLButtonElement>('button')!
const numbers = (row: HTMLElement) => [...row.querySelectorAll('code > div > span:first-child')].map(item => item.textContent)
const group = (name: string) => document.querySelector<HTMLElement>(`section[aria-label="${name}"]`)!
const all = (name: string) => [...group(name).querySelectorAll('button')].find(item => /all$/.test(item.textContent ?? ''))!
function expect(ok: boolean, message: string) { if (!ok) throw new Error(message) }

async function run() {
  show('new')
  await pause(1200)
  expect(group('Context').querySelectorAll('[data-prompt-section]').length === 6, 'one row per piece of context')
  expect(group('Tools').querySelectorAll('[data-prompt-section]').length === 2, 'one row per tool')
  expect(rows().every(row => button(row).ariaExpanded === 'false' && !row.querySelector('code')), 'all start collapsed')
  expect(rows().every(row => row.scrollWidth <= row.clientWidth + 1), 'rows fit the panel')

  expect(rows()[5].textContent!.includes('Freehand agent') && rows()[5].textContent!.includes('/home/me/.nubols/agents/freehand.md'), 'an agent is named like its card, with its file')
  expect(!document.querySelector('[data-orientation=vertical]')?.getClientRects().length, 'no scrollbar behind the titles')
  const places = () => [...button(rows()[0]).children].slice(1).map(item => item.getBoundingClientRect().top - button(rows()[0]).getBoundingClientRect().top).join()
  const closed = places()
  button(rows()[0]).click(); button(rows()[4]).click(); button(rows()[6]).click()
  await pause(500)
  expect(places() === closed, `opening a row does not move what is in it: ${closed} then ${places()}`)
  expect(numbers(rows()[0]).length === 120 && numbers(rows()[0])[0] === '1', 'instructions numbered 1 to 120')
  expect(numbers(rows()[4]).join() === '1', 'a rule has its own numbers')
  expect(numbers(rows()[6])[0] === '1' && rows()[6].textContent!.includes('"parameters"'), 'a tool opens to its definition')
  expect(!rows()[1].querySelector('code'), 'the others stay closed')

  const viewport = document.querySelector<HTMLElement>('[data-scroll-viewport]')!
  viewport.scrollTop = 900
  await pause(100)
  const top = viewport.getBoundingClientRect().top
  expect(Math.abs(button(rows()[0]).getBoundingClientRect().top - top) <= 1, 'the open title stays in view')
  button(rows()[0]).click()
  await pause(500)
  expect(!rows()[0].querySelector('code'), 'it closes')
  expect(button(rows()[0]).getBoundingClientRect().top >= top - 1, 'the closed row is still in view')

  all('Context').click()
  await pause(500)
  expect(rows().slice(0, 6).every(row => row.querySelector('code')) && !rows()[7].querySelector('code'), 'Expand all opens its own group')
  all('Context').click()
  await pause(500)
  expect(rows().slice(0, 6).every(row => !row.querySelector('code')), 'Collapse all closes it')

  show('old')
  await pause(800)
  expect(group('Context').querySelectorAll('[data-prompt-section]').length === 1, 'an older runtime shows the whole prompt as one piece')
  button(rows()[0]).click()
  await pause(400)
  expect(numbers(rows()[0]).join() === '1,2', 'with its text')
  show('new2')
  await pause(800)
  button(rows()[3]).click(); button(rows()[5]).click()
  await pause(500)
  document.getElementById('results')!.textContent = 'PASS: the system prompt opens piece by piece'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
