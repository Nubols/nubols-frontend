// Serve with `bun run dev`, then open /tests/capabilities.browser.html (?stay=mcp|rule|empty to look at one page).
import { createRoot } from 'react-dom/client'
import { ConnectionsView } from '../src/components/layout/ConnectionsView'
import { TooltipProvider } from '../src/components/ui/tooltip'
import { configureRuntimeTransport } from '../src/lib/api'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

localStorage.removeItem('nubols-rule-folders')
type Rule = { name: string; content: string; scope: string; source: string; folder?: string }
const rules: Rule[] = []
const requests: string[] = []
let oldRuntime = false
configureRuntimeTransport({
  async request(path, init) {
    const url = new URL(path, 'http://runtime'), method = init?.method ?? 'GET', folder = url.searchParams.get('folder') ?? undefined
    const name = decodeURIComponent(url.pathname.split('/').at(-1)!)
    const source = `${folder ?? '/home/me'}/.nubols/rules/${name}.md`
    if (method !== 'GET') requests.push(`${method} ${path}`)
    if (url.pathname === '/capabilities') {
      const asked = url.searchParams.getAll('folder')
      return Response.json({ mcps: [], skills: [], commands: [], hooks: [], tools: [], rules: rules.filter(rule => !rule.folder || asked.includes(rule.folder)) })
    }
    if (folder === '.' && !oldRuntime) return Response.json({ error: 'Choose an existing project folder' }, { status: 400 })
    const at = rules.findIndex(rule => rule.source === source)
    if (method === 'PUT') { rules.push({ name, content: JSON.parse(String(init!.body)).content, scope: folder ? 'project' : 'workspace', source, folder }); return Response.json({ ok: true }) }
    if (method === 'DELETE') { rules.splice(at, 1); return Response.json({ ok: true }) }
    return Response.json({ content: rules[at]?.content ?? '', revision: at < 0 ? 'missing' : 'one', exists: at >= 0, source })
  },
  stream: () => ({ cancel() {} }),
  reconnectingStream: () => ({ cancel() {} }),
} satisfies RuntimeTransport)

createRoot(document.getElementById('root')!).render(<TooltipProvider><div className="flex h-screen">
  <ConnectionsView mcps={[]} onRefresh={async () => {}} chatFolders={['/work/api', '/home/me', '/work/api', '/work/web']} runtimeFolder="/home/me" />
</div></TooltipProvider>)

const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const pause = (ms = 350) => new Promise(resolve => setTimeout(resolve, ms))
const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent!.trim().startsWith(text) || item.ariaLabel === text)!
const card = (text: string) => [...document.querySelectorAll<HTMLElement>('article')].find(item => item.textContent!.includes(text))
const type = (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
const field = (label: string) => document.querySelector<HTMLInputElement>(`[aria-label="${label}"], [placeholder="${label}"]`)!
async function openTab(name: string) {
  const tab = [...document.querySelectorAll<HTMLElement>('[role=tab]')].find(item => item.textContent === name)!
  tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); await pause()
}
async function choose(option: string) {
  button('Where the rule applies').click(); await pause()
  const options = [...document.querySelectorAll<HTMLElement>('[role=option]')]
  options.find(item => item.textContent === option)!.click(); await pause()
  return options.map(item => item.textContent)
}
const wide = innerWidth >= 640
async function run() {
  const stay = new URLSearchParams(location.search).get('stay')
  await pause(900)
  const newButtons = () => [...document.querySelectorAll<HTMLButtonElement>('main button')].filter(item => /^New /.test(item.textContent!))
  assert(document.querySelector('main h2')!.textContent === 'No MCPs yet' && !document.querySelector('article') && newButtons().length === 2, 'an empty list says so, without a card')
  // Everything in the empty state stays put between tabs.
  const places = new Set<string>()
  for (const kind of ['Skills', 'Commands', 'Hooks', 'Rules', 'MCPs']) {
    await openTab(kind)
    const text = document.querySelector('main h2 + p')!, range = document.createRange()
    range.selectNodeContents(text)
    const lines = new Set([...range.getClientRects()].map(box => Math.round(box.top))).size
    places.add([lines, ...[document.querySelector('main h2')!, text, newButtons()[1]].map(item => item.getBoundingClientRect().top)].join())
  }
  assert(places.size === 1, `same lines and places in every tab: ${[...places].join(' | ')}`)
  if (stay === 'empty') return
  newButtons()[1].click(); await pause(700)
  const transport = field('MCP transport').getBoundingClientRect(), url = field('https://example.com/mcp').getBoundingClientRect()
  if (wide) assert(transport.top === url.top && transport.bottom === url.bottom, `Transport and Server URL line up: ${transport.top}-${transport.bottom} and ${url.top}-${url.bottom}`)
  else assert(transport.height === url.height && transport.left === url.left && transport.width === url.width, `stacked fields match: ${transport.height} and ${url.height}`)
  if (stay === 'mcp') return
  button('Close capability editor').click(); await pause()

  await openTab('Rules')
  assert(document.querySelector('main h2')!.textContent === 'No rules yet', 'names the kind'); newButtons()[1].click(); await pause(700)
  assert(document.body.textContent!.includes('/home/me/.nubols/rules/title.md'), 'shows where a rule for all chats is saved')
  type(field('Title'), 'Use Tabs'); type(field('Write the rule here.'), 'Use tabs.'); await pause()
  const options = await choose('api')
  assert(options.join() === 'All chats,api,web,Another folder…', `the projects of the chats: ${options.join()}`)
  assert(document.body.textContent!.includes('/work/api/.nubols/rules/use-tabs.md'), 'shows the project path')
  if (stay === 'rule') { await choose('Another folder…'); type(field('Project folder'), '/work/other'); return }
  oldRuntime = true; button('Save').click(); await pause()
  assert(document.body.textContent!.includes('This runtime is too old') && !requests.length, 'an old runtime, which would save it for all chats, is not asked to')
  oldRuntime = false; button('Save').click(); await pause(700)
  assert(requests.at(-1) === 'PUT /capabilities/rules/use-tabs?folder=%2Fwork%2Fapi', `saved in the project: ${requests.at(-1)}`)
  assert(card('use-tabs')?.textContent!.includes('api'), 'listed with its project')

  button('New Rule').click(); await pause(700)
  type(field('Title'), 'use-tabs'); type(field('Write the rule here.'), 'Somewhere else.')
  await choose('Another folder…')
  button('Save').click(); await pause()
  assert(document.body.textContent!.includes('Choose the folder this rule is for.'), 'asks for the folder')
  type(field('Project folder'), '/work/other'); await pause()
  button('Save').click(); await pause(700)
  assert(document.querySelectorAll('article').length === 2, 'a rule of the same name in a folder without chats is listed too')

  card('other')!.click(); await pause(700)
  assert(!field('Where the rule applies') && document.body.textContent!.includes('/work/other/.nubols/rules/use-tabs.md') && field('Write the rule here.').value === 'Somewhere else.', 'opens the right one')
  button('Delete').click(); await pause(); button('Confirm delete').click(); await pause(700)
  assert(requests.at(-1) === 'DELETE /capabilities/rules/use-tabs?folder=%2Fwork%2Fother' && document.querySelectorAll('article').length === 1, `deletes only that one: ${requests.at(-1)}`)
}
void run().then(() => { document.getElementById('results')!.textContent = 'PASS: aligned fields; rules for all chats or a project; empty list opens the editor' })
  .catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
