// Serve with `bun run dev`, then open /tests/agentCards.browser.html.
import { createRoot } from 'react-dom/client'
import { useCallback, useState } from 'react'
import { AgentsView } from '../src/components/layout/AgentsView'
import { configureRuntimeTransport, fetchAgents, type AgentInfo, type ModelInfo } from '../src/lib/api'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

// The agents as files, as the runtime keeps them.
const files: Record<string, string> = {
  Default: '---\nmodel: anthropic/claude-haiku-5-5\nreasoning_effort: low\nsecurity_mode: full\n---\n\nBe brief.\n',
  configurer: '---\ndescription: Inspect, explain, configure, and verify Nubols settings and capabilities\nreasoning_effort: medium\ntools:\n  configure: allow\n  read_file: allow\n---\n\nHelp.\n',
  freehand: '---\ncustom: kept\nmodel: anthropic/claude-opus-5-6\nmcp: []\ntools:\n  bash: ask\n  web_search: allow\n---\n\nWork freely.\n',
}
const parse = (name: string): AgentInfo => {
  const [, head, prompt] = /^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/.exec(files[name])!
  const agent: Record<string, unknown> = { name, prompt: prompt.trim(), icon: '' }
  let tools: Record<string, string> | null = null
  for (const line of head.split('\n')) {
    const [key, value] = line.trim().split(/:\s*(.*)/)
    if (line.startsWith(' ')) { if (tools) tools[key] = value; continue }
    tools = key === 'tools' ? agent.tools = {} as Record<string, string> : null
    if (['description', 'icon', 'color', 'model', 'reasoning_effort', 'security_mode'].includes(key)) agent[key] = value
    if (key === 'base_instructions') agent[key] = value === 'true'
  }
  return agent as unknown as AgentInfo
}
const ordinary = { bash: 'allow', read_file: 'allow', web_search: 'allow' }
const revision = (name: string) => files[name] ? `r${files[name].length}-${files[name].slice(4, 40)}` : 'missing'
const saves: string[] = []
/** How the server answers when asked for a file. */
const documents = { after: 0, fails: false }
const shipped = 'You are Nubols on {{model}}.\n\n## Working Style\n\n- Read the relevant code before editing.\n' + '- Keep changes small.\n'.repeat(40)
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })
configureRuntimeTransport({ request: async (path: string, init?: RequestInit) => {
  await new Promise(resolve => setTimeout(resolve, 30))
  const name = decodeURIComponent(path.split('/').at(-1)!)
  if (path === '/agents') {
    const profile = parse('Default')
    return json({ default: { tools: ordinary, ...profile, description: 'Default session configuration', ordinary_tools: ordinary, instructions: shipped, profile },
      agents: Object.keys(files).filter(key => key !== 'Default').map(parse) })
  }
  if (path.startsWith('/configuration/documents/')) {
    const now = { ...documents }
    await wait(now.after)
    if (now.fails) return json({ error: 'offline' }, 503)
  }
  if (path.startsWith('/configuration/documents/agents/')) return files[name]
    ? json({ content: files[name], revision: revision(name), exists: true, source: '', agent: parse(name) }) : json({ content: '', revision: 'missing', exists: false, source: '' })
  if (path.startsWith('/agents/')) {
    const body = JSON.parse(String(init?.body)) as { agent_md: string; expected_revision: string }
    if (body.expected_revision !== revision(name)) return json({ error: 'stale' }, 409)
    files[name] = body.agent_md; saves.push(name)
    return json({ ok: true }, 201)
  }
  if (path.startsWith('/capabilities/agents/') && init?.method === 'DELETE') { delete files[name]; return json({ ok: true }) }
  if (path === '/capabilities') return json({ mcps: [], skills: [], commands: [], hooks: [], rules: [], tools: [] })
  return json({}, 404)
} } as unknown as RuntimeTransport)

const models = [['anthropic/claude-haiku-5-5', 'Claude Haiku 5.5'], ['anthropic/claude-opus-5-6', 'Claude Opus 5.6'], ['anthropic/claude-sonnet-5-6', 'Claude Sonnet 5.6']]
  .map(([slug, display_name]) => ({ slug, display_name, provider: 'anthropic', reasoning_efforts: ['low', 'medium', 'high'] })) as unknown as ModelInfo[]
const nothing = () => {}
// eslint-disable-next-line react-refresh/only-export-components
function Page({ first }: { first: AgentInfo[] }) {
  const [agents, setAgents] = useState(first)
  const refresh = useCallback(async () => setAgents(await fetchAgents()), [])
  return <div className="flex h-screen bg-[var(--color-surface-page)]"><AgentsView agents={agents} mcps={[]} onSend={nothing} onRefreshAgents={refresh} reasoningEffort="low" reasoningEffortOverride={null} inheritedReasoningEffort="low"
    onSwitchReasoningEffort={nothing} models={models} model="" modelOverride={null} inheritedModel="" onSwitchModel={nothing} /></div>
}
createRoot(document.getElementById('root')!).render(<Page first={await fetchAgents()} />)

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const until = async (value: () => unknown, label: string) => { for (let i = 0; i < 60; i++) { if (value()) return; await wait(50) } throw new Error(label) }
const card = (name: string) => [...document.querySelectorAll('article')].find(item => item.querySelector('h2')?.textContent === name)!
const press = (element: Element | null | undefined, label: string) => { if (!element) throw new Error(`missing: ${label}`); (element as HTMLElement).click() }
const option = (text: string) => [...document.querySelectorAll('[role=option]')].find(item => item.textContent?.includes(text) || item.getAttribute('aria-label') === text)
const settled = async () => { press(document.body, 'body'); document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(250) }

const check = async () => {
  await until(() => card('Freehand'), 'cards')
  await wait(700)
  assert(/Claude Haiku 5\.5.*Medium/.test(card('Configurer').textContent!) && !card('Configurer').textContent!.includes('(Default)'), `an inherited model with an effort of its own is not the default: ${card('Configurer').textContent}`)
  assert(card('Default').textContent!.includes('(Default)') && !card('Freehand').textContent!.includes('(Default)'), 'the Default agent has the default model, an agent with its own does not')
  assert(card('Freehand').textContent!.includes('Add a description'), 'an agent without a description invites one')
  assert(!card('Default').querySelector('[aria-label^="Delete"]') && !card('Configurer').querySelector('[aria-label^="Delete"]'), 'built-in agents cannot be deleted')
  assert(card('Configurer').querySelector('[aria-label="Security mode: Full access"]'), 'inherited security is shown')

  const stop = new URLSearchParams(location.search).get('stop')
  if (stop === 'cards') return 'PASS: stopped at the cards'
  press(card('Freehand').querySelector('[aria-label^="Tools"]'), 'tools'); await wait(250)
  if (stop === 'tools') return 'PASS: stopped at the tools'
  const bash = document.querySelector('[role=radiogroup][aria-label="Bash"]')!
  press([...bash.querySelectorAll('button')].find(item => item.textContent === 'Allow'), 'Allow'); await wait(20)
  press([...document.querySelector('[role=radiogroup][aria-label="Read File"]')!.querySelectorAll('button')].find(item => item.textContent === 'Ask'), 'Ask')
  await until(() => files.freehand.includes('bash: allow') && files.freehand.includes('read_file: ask'), 'both quick tool changes are saved')
  assert(files.freehand.includes('custom: kept') && files.freehand.includes('mcp: []') && files.freehand.includes('web_search: allow'), 'the rest of the file is kept')
  assert(!document.querySelector('[aria-label="Edit your agent"]') && card('Freehand'), 'using a control does not open the agent')
  await settled()

  press(card('Freehand').querySelector('[aria-label="Change icon"]'), 'icon'); await wait(200); press(option('rocket'), 'rocket')
  await until(() => files.freehand.includes('icon: rocket'), 'the icon is saved')
  await until(() => card('Freehand').querySelector('.lucide-rocket'), 'the icon is shown')
  press(card('Freehand').querySelector('[aria-label="Change icon"]'), 'icon again'); await wait(200); press(option('Teal'), 'teal')
  await until(() => files.freehand.includes('color: teal'), 'the color is saved')
  const probe = document.body.appendChild(document.createElement('i')); probe.style.color = 'var(--color-data-series-6)'
  const teal = getComputedStyle(probe).color; probe.remove()
  await until(() => getComputedStyle(card('Freehand').querySelector('.lucide-rocket')!).color === teal, "the icon has the app's teal")
  assert(option('Teal')?.ariaSelected === 'true', 'the colors stay open and show the choice')
  assert([...document.querySelectorAll('[role=listbox][aria-label="Icon"] svg')].every(item => getComputedStyle(item).color === teal), 'every icon to choose from has it')
  if (stop === 'colors') { await wait(400); return 'PASS: stopped at the colors' }
  await settled()
  press(card('Freehand').querySelector('[aria-label^="Security mode"]'), 'security'); await wait(200); press(option('Sandbox'), 'Sandbox')
  await until(() => files.freehand.includes('security_mode: sandbox'), 'security is saved')
  press(card('Configurer').querySelector('[aria-label^="Model and"]'), 'model'); await wait(200); press(option('Claude Sonnet 5.6'), 'Sonnet')
  await until(() => files.configurer.includes('model: anthropic/claude-sonnet-5-6'), 'the model is saved')
  assert(files.configurer.includes('reasoning_effort: medium'), 'the effort stays')
  press(option('Claude Haiku 5.5'), 'Haiku')
  await until(() => !files.configurer.includes('\nmodel:'), 'choosing the default model inherits it again')
  await settled()

  // On phones, one highlight height and the description's text size; a finger gets more than the highlight.
  const controls = [...card('Default').querySelectorAll<HTMLElement>('[aria-label^="Model and"], [aria-label^="Security mode"], [aria-label^="Tools"]')]
  const heights = controls.map(item => item.getBoundingClientRect().height)
  assert(controls.length === 3 && new Set(heights).size === 1, `the last row's controls are as high as each other: ${heights}`)
  if (innerWidth < 640) {
    const size = (element: Element) => getComputedStyle(element).fontSize
    assert(controls.every(item => size(item) === size(card('Default').querySelector('p')!)), `they have the description's text size: ${controls.map(size)}`)
    const box = controls[1].getBoundingClientRect()
    assert(box.height === 32 && document.elementFromPoint(box.left + 16, box.bottom + 5) === controls[1], 'a tap just below the highlight still counts')
  }

  // The list has all of an agent: a slow server does not hold the editor back.
  documents.after = 1200
  files.freehand = files.freehand.replace('Work freely.', 'Work freely, from another device.')
  press(card('Freehand').querySelector('h2 button'), 'open on a slow connection')
  await wait(100)
  const draft = (label: string) => document.querySelector<HTMLInputElement>(label)!
  const save = () => [...document.querySelectorAll('button')].find(item => /^\s*Save/.test(item.textContent ?? ''))!
  assert(document.querySelector('.document-panel') && [...document.querySelectorAll('textarea')].some(item => item.value === 'Work freely.'), 'the editor opens before its file arrives')
  const about = draft('[aria-label="Description"]')
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(about), 'value')!.set!.call(about, 'Typed early'); about.dispatchEvent(new Event('input', { bubbles: true })); await wait(50)
  assert(save().disabled, 'it cannot be saved before its file arrives')
  await until(() => !save().disabled, 'then it can')
  assert(about.value === 'Typed early' && [...document.querySelectorAll('textarea')].some(item => item.value === 'Work freely, from another device.'), 'what was typed stays, the rest is the latest')
  press(document.querySelector('[aria-label="Close agent builder"]'), 'close'); await until(() => card('Freehand'), 'the cards'); await wait(400)
  documents.after = 0; documents.fails = true
  press(card('Freehand').querySelector('h2 button'), 'open without a connection')
  await until(() => document.body.textContent!.includes('Could not load the latest Freehand'), 'it says why it cannot be saved')
  assert(save().disabled, 'and does not save')
  documents.fails = false
  press(document.querySelector('[aria-label="Close agent builder"]'), 'close again'); await until(() => card('Freehand'), 'the cards again'); await wait(400)
  files.freehand = files.freehand.replace(', from another device', '')

  press(card('Default').querySelector('h2 button'), 'open Default')
  await until(() => document.querySelector('.document-panel'), 'the Default editor')
  const field = () => document.querySelector<HTMLTextAreaElement>('textarea[placeholder^="What should this agent always know"]')!
  const own = () => [...document.querySelectorAll('label')].find(item => item.textContent?.includes('own instructions'))!
  const starts = () => document.getElementById(own().htmlFor)!.getAttribute('aria-checked') === 'true'
  const type = (text: string) => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), text); field().dispatchEvent(new Event('input', { bubbles: true })) }
  const button = (text: string) => [...document.querySelectorAll('button')].find(item => item.textContent?.includes(text))
  assert(field().value === 'Be brief.' && starts(), `Default shows what its file adds, like any agent: ${field().value}`)
  press(button('Read them'), 'Read them'); await wait(100)
  assert(document.querySelector('[role=region][aria-label$="own instructions"]')?.textContent === shipped.trim(), 'the shipped text can be read')
  const reader = document.querySelector('[role=region][aria-label$="own instructions"]')!.closest('[data-scroll-viewport]')!
  assert(reader.clientHeight < 300 && reader.scrollHeight > reader.clientHeight && reader.hasAttribute('data-fade-end'), `a long shipped text scrolls in its own space: ${reader.clientHeight}, ${reader.scrollHeight}`)
  assert(button('Reset to original'), 'a changed text can be reset')
  const name = document.querySelector<HTMLInputElement>('input[aria-label="Name"]')!
  const pen = document.createElement('canvas').getContext('2d')!; pen.font = getComputedStyle(name).font
  const font = pen.measureText('F'), line = name.getBoundingClientRect(), icon = name.parentElement!.querySelector('button')!.getBoundingClientRect()
  const middle = line.top + line.height / 2 + (font.fontBoundingBoxAscent - font.fontBoundingBoxDescent - font.actualBoundingBoxAscent) / 2
  assert(getComputedStyle(name.previousElementSibling!, '::before').content === '"\u200b"', 'what aligns them is invisible')
  assert(Math.abs(middle - (icon.top + icon.bottom) / 2) <= 0.75, `the name's capitals are level with its icon: ${middle} and ${(icon.top + icon.bottom) / 2}`)
  if (stop === 'default') { await wait(500); return 'PASS: stopped at Default' }
  const view = field().closest('[data-scroll-viewport]')!
  const edges = () => `${view.hasAttribute('data-fade-start') ? 'top' : ''}${view.hasAttribute('data-fade-end') ? 'bottom' : ''}`
  assert(edges() === '' && field().getBoundingClientRect().height >= view.clientHeight - 1, 'a short text fills the space without a fade')
  const space = view.clientHeight
  type(Array.from({ length: 80 }, (_, line) => `Nubols line ${line + 1}`).join('\n')); await wait(300)
  assert(view.clientHeight === space && view.scrollHeight > space * 1.5, `a long text scrolls in the same space: ${space}, ${view.clientHeight}, ${view.scrollHeight}`)
  assert(edges() === 'bottom', `at the top only the bottom fades: ${edges()}`)
  view.scrollTop = 300; await wait(200)
  assert(edges() === 'topbottom', `in the middle both fade: ${edges()}`)
  const thumb = view.parentElement!.querySelector('[data-orientation=vertical] > *')!
  assert(getComputedStyle(thumb).cursor === 'pointer', 'the scrollbar shows the pointer')
  if (stop === 'long') return 'PASS: stopped at a long text'
  view.scrollTop = 99999; await wait(200)
  assert(edges() === 'top', `at the end only the top fades: ${edges()}`)
  type(''); await wait(50); press(own(), 'leave them out'); await wait(50)
  assert(field().value === shipped.trim() && !starts(), 'without a text of its own it gets the shipped one to edit')
  press(own(), 'use them again'); await wait(50)
  assert(field().value === '' && starts(), 'the unedited copy goes away')
  press(own(), 'leave them out again'); await wait(50); type('You are Bob.'); await wait(50); press(button('Save changes'), 'save')
  await until(() => files.Default.includes('base_instructions: false') && files.Default.endsWith('\n\nYou are Bob.\n'), 'an edited text replaces the shipped one')
  await until(() => card('Default'), 'back at the cards'); await wait(400)
  press(card('Default').querySelector('h2 button'), 'open Default again')
  await until(() => document.querySelector('.document-panel') && field()?.value === 'You are Bob.' && !starts(), 'the edited text is shown')
  press(button('Reset to original'), 'reset'); await wait(50)
  assert(field().value === '' && starts() && !button('Reset to original'), 'reset brings the shipped text back')
  // Turning them off also brings the Reset button in and fills the text.
  const places = () => [...document.querySelectorAll('.document-layout input, .document-layout h2, .document-layout label, .document-layout [role=switch], .document-layout [data-scroll-viewport]')]
    .map(item => { const box = item.getBoundingClientRect(); return `${item.tagName} ${box.top.toFixed(2)}+${box.height.toFixed(2)}` })
  await wait(500)
  const still = places()
  press(own(), 'switch off'); await wait(300)
  const moved = places().flatMap((place, index) => place === still[index] ? [] : `${still[index]} > ${place}`)
  // On a phone the Reset button takes a line of its own.
  assert(button('Reset to original') && (innerWidth < 640 || !moved.length), `the switch moves nothing: ${moved.join(', ')}`)
  press(own(), 'switch on'); await wait(50)
  press(button('Save changes'), 'save the reset')
  await until(() => !files.Default.includes('base_instructions') && !files.Default.includes('You are'), 'the shipped text is not copied into the file')
  assert(files.Default.includes('model: anthropic/claude-haiku-5-5'), 'reset keeps the model')
  await until(() => card('Freehand'), 'cards again'); await wait(400)

  press(card('Freehand').querySelector('h2 button'), 'open')
  await until(() => document.querySelector('.document-panel'), 'a click on the card opens its editor'); await wait(400)
  assert(document.querySelector<HTMLInputElement>('input[aria-label="Name"]')!.value === 'Freehand', 'the name starts with a capital, like its card')
  assert(!button('Reset to original'), 'only Default has shipped instructions to go back to')
  const instructions = [...document.querySelectorAll('textarea')].find(item => item.value === 'Work freely.')!
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(instructions, ''); instructions.dispatchEvent(new Event('input', { bubbles: true })); await wait(50)
  press(button('Save changes'), 'save without instructions')
  await until(() => files.freehand.endsWith('\n---\n\n\n'), 'an agent is saved without instructions')
  await until(() => card('Freehand'), 'the cards after saving'); await wait(400)
  press(card('Freehand').querySelector('h2 button'), 'open it again')
  await until(() => document.querySelector('.document-panel'), 'the editor again'); await wait(400)
  const fields = [...document.querySelectorAll('.document-panel [aria-haspopup=listbox]')] as HTMLButtonElement[]
  const servers = fields.find(item => item.closest('div')?.parentElement?.textContent?.includes('Outside services'))
  assert(servers && !servers.disabled, 'with no MCP servers the list can still be opened')
  press(servers, 'MCP servers'); await wait(250)
  assert(document.body.textContent!.includes('No MCP servers yet. Add one in Capabilities.'), 'it says where to add one')
  if (stop === 'empty') return 'PASS: stopped at the empty list'
  await settled()
  press(button('Runtime overrides'), 'overrides'); await wait(350)
  if (stop === 'editor') return 'PASS: stopped at the editor'
  assert(starts() && field().value === '', 'every agent has the same choice above its instructions')
  const panel = document.querySelector('.document-panel')!.getBoundingClientRect(), title = document.querySelector('.document-panel h3')!
  const range = document.createRange(); range.selectNodeContents(title)
  const text = range.getBoundingClientRect()
  const bin = document.querySelector('.document-header-actions [aria-label="Delete Freehand"]')!
  assert(innerWidth < 640 || Math.abs(bin.getBoundingClientRect().left - panel.left) < 1, `the bin starts where the settings card does: ${bin.getBoundingClientRect().left} and ${panel.left}`)
  press(bin, 'Delete'); await wait(250)
  assert(files.freehand, 'deleting asks first')
  press([...document.querySelectorAll('[role=dialog] button')].find(item => item.textContent === 'Delete'), 'confirm')
  await until(() => !files.freehand && !card('Freehand') && card('Default'), 'the agent is deleted and the list is back')
  return `PASS: cards save tools, icon, security and model; deleting asks; panel gap ${Math.round(text.top - panel.top)} above, ${Math.round(text.left - panel.left)} beside; ${saves.length} saves`
}
const results = document.getElementById('results')!
void check().then(text => { results.textContent = text }, error => { results.textContent = 'FAIL: ' + error.message })
