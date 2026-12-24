// Serve with `bun run dev`, then open /tests/addedProviders.browser.html.
import { createRoot } from 'react-dom/client'
import { ProviderSettings } from '../src/components/workspace/ProviderSettings'
import type { AddedProvider, ProviderType } from '../src/lib/providerStatus'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

// The forms as the runtime sends them (added_provider_types).
const types = [
  {"description": "LM Studio, vLLM, llama.cpp, or Ollama on another computer", "fields": [{"id": "url", "kind": "text", "label": "Address", "placeholder": "http://localhost:1234/v1", "required": true}, {"id": "api_key", "kind": "key", "label": "API key", "placeholder": "Only if the server asks for one", "required": false}, {"id": "protocol", "kind": "choice", "label": "API format", "options": [{"label": "OpenAI Chat Completions", "value": "chat_completions"}, {"label": "OpenAI Responses", "value": "responses"}, {"label": "Anthropic Messages", "value": "messages"}], "placeholder": "", "required": true}, {"id": "models", "kind": "models", "label": "Models", "placeholder": "Empty: ask the server", "required": false}, {"id": "context_window", "kind": "number", "label": "Context size in tokens", "placeholder": "Empty: use the default", "required": false}], "id": "custom", "title": "Local or custom server"},
  {"description": "Models deployed in your Azure resource", "fields": [{"id": "resource", "kind": "text", "label": "Resource name", "placeholder": "my-resource", "required": true}, {"id": "models", "kind": "models", "label": "Deployment names", "placeholder": "gpt-5.6-sol, my-deployment", "required": true}, {"id": "auth", "kind": "choice", "label": "Sign in with", "options": [{"label": "API key", "value": "key"}, {"label": "Azure CLI", "value": "cli"}], "placeholder": "", "required": true}, {"id": "api_key", "kind": "key", "label": "API key", "placeholder": "", "required": true, "when": {"auth": "key"}}], "id": "azure", "title": "Azure OpenAI"},
  {"description": "Gemini and partner models in your Google Cloud project", "fields": [{"id": "project", "kind": "text", "label": "Project ID", "placeholder": "my-project", "required": true}, {"id": "location", "kind": "text", "label": "Region", "placeholder": "global", "required": false}, {"id": "models", "kind": "models", "label": "Models", "placeholder": "google/gemini-3-pro", "required": true}, {"id": "auth", "kind": "choice", "label": "Sign in with", "options": [{"label": "Google Cloud CLI", "value": "cli"}, {"label": "Access token", "value": "key"}], "placeholder": "", "required": true}, {"id": "api_key", "kind": "key", "label": "Access token", "placeholder": "", "required": true, "when": {"auth": "key"}}], "id": "google-vertex", "title": "Vertex AI"},
  {"description": "Models with Bedrock's OpenAI-compatible API", "fields": [{"id": "region", "kind": "text", "label": "Region", "placeholder": "us-east-1", "required": true}, {"id": "api_key", "kind": "key", "label": "Bedrock API key", "placeholder": "", "required": true}, {"id": "models", "kind": "models", "label": "Models", "placeholder": "Empty: ask Bedrock", "required": false}], "id": "amazon-bedrock", "title": "Amazon Bedrock"},
  {"description": "Pay per use with a key from platform.openai.com", "fields": [{"id": "api_key", "kind": "key", "label": "API key", "placeholder": "sk-…", "required": true}], "id": "openai", "title": "OpenAI API"},
  {"description": "Pay per use with a key from platform.claude.com", "fields": [{"id": "api_key", "kind": "key", "label": "API key", "placeholder": "sk-ant-…", "required": true}], "id": "anthropic", "title": "Anthropic API"},
] as ProviderType[]

const calls: { route: string; method: string; body: Record<string, string> }[] = []
let providers: AddedProvider[] = []
let working = false
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
const makeTransport = (supported: boolean) => ({
  request: async (route: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, string>
    if (method !== 'GET') calls.push({ route, method, body })
    if (!route.startsWith('/providers') || !supported) return json({ error: 'not found' }, 404)
    if (route === '/providers/test') return json(working
      ? { ok: true, model: 'local-one', models: ['local-one', 'local-two'], milliseconds: 420 }
      : { ok: false, error: 'Nothing answered at http://localhost:1234/v1. Check the address and that the server is running.' })
    if (route === '/providers' && method === 'GET') return json({ providers, types })
    if (method === 'DELETE') { providers = []; return new Response(null, { status: 204 }) }
    const { api_key: key, ...fields } = body
    const saved = { ...providers[0], ...fields, id: 'lab', base_url: body.url ?? providers[0]?.base_url, models: [], has_key: Boolean(key) || Boolean(providers[0]?.has_key) } as unknown as AddedProvider
    providers = [saved]
    return json(saved, method === 'POST' ? 201 : 200)
  },
}) as unknown as RuntimeTransport

let changed = 0
let connected: string[] = []
const root = createRoot(document.getElementById('root')!)
const render = (transport: RuntimeTransport) => root.render(
  <div className="mx-auto max-w-2xl p-6"><ProviderSettings transport={transport} environment="remote" onProviderConnected={() => { changed++ }} onConnectionsChange={ids => { connected = ids }} /></div>)
render(makeTransport(true))

const pause = (ms = 250) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const page = () => document.getElementById('root')!
const button = (label: string) => [...page().querySelectorAll<HTMLButtonElement>('button')].filter(b => b.textContent?.trim() === label).at(-1)
const field = (label: string) => [...page().querySelectorAll('label')].find(l => l.textContent?.startsWith(label))?.querySelector('input')
const type = (label: string, value: string) => {
  const input = field(label)
  if (!input) throw new Error(`no field ${label}`)
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const choose = async (control: string, option: string) => {
  const trigger = page().querySelector<HTMLButtonElement>(`button[aria-label^="${control}"]`)!
  trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }))
  trigger.click(); await pause()
  const item = [...document.querySelectorAll<HTMLElement>('[role^="menuitem"],[role="option"]')].find(node => node.textContent?.includes(option))
  if (!item) throw new Error(`no option ${option}`)
  item.click(); await pause()
}
const last = () => calls.at(-1)!

async function run() {
  await pause(500)
  button('Add')!.click(); await pause()
  assert(button('Save')!.disabled && button('Test')!.disabled, 'the address is needed first')
  assert(page().textContent?.includes('localhost is that computer, not yours'), 'a remote runtime explains localhost')
  type('Name', 'Lab'); type('Address', 'http://localhost:1234/v1'); await pause()
  assert(!button('Save')!.disabled, 'the key is optional for a custom server')
  button('Test')!.click(); await pause()
  assert(page().textContent?.includes('Nothing answered at'), 'the exact error is shown')
  type('Address', 'http://192.168.1.5:1234/v1'); type('API key', 'secret'); await pause()
  assert(!page().textContent?.includes('Nothing answered at'), 'a change clears the last result')
  assert(page().textContent?.includes('not encrypted'), 'a key over plain http to another computer is warned about')
  working = true
  button('Test')!.click(); await pause()
  assert(page().textContent?.includes('local-one answered in 0.4 s. 2 models available.'), 'a working test says what answered')
  assert(providers.length === 0, 'testing saves nothing')
  button('Save')!.click(); await pause()
  assert(last().method === 'POST' && last().route === '/providers' && last().body.type === 'custom' && last().body.api_key === 'secret', 'Save creates it')
  assert(!button('Save') && page().textContent?.includes('Custom server') || page().textContent?.includes('at http://192.168.1.5:1234/v1'), 'the new row shows where it runs')
  assert(changed === 1 && connected.includes('lab'), 'the models reload and it counts as connected')

  button('Edit')!.click(); await pause()
  assert(field('Name')!.value === 'Lab' && field('API key')!.value === '', 'the form is filled in, without the key')
  assert(field('API key')!.placeholder.includes('Saved'), 'it says that a key is saved')
  type('Name', 'Lab two'); await pause()
  button('Save')!.click(); await pause()
  assert(last().method === 'PUT' && last().route === '/providers/lab' && !('api_key' in last().body), 'an untouched key is not sent')
  assert(page().textContent?.includes('Lab two'), 'the new name is shown')

  // Another type has its own fields; signing in with the CLI needs no key.
  button('Add')!.click(); await pause()
  await choose('Provider type', 'Azure OpenAI')
  assert(field('Resource') && field('Deployment names') && field('API key') && !field('Address'), 'Azure has its own fields')
  type('Resource', 'contoso'); type('Deployment names', 'gpt'); await pause()
  assert(button('Save')!.disabled, 'Azure with a key needs the key')
  button('Cancel')!.click(); await pause()
  assert(!field('Resource'), 'Cancel closes the form')

  button('Remove')!.click(); await pause()
  assert(calls.every(call => call.method !== 'DELETE'), 'Remove asks first')
  button('Remove')!.click(); await pause()
  assert(last().method === 'DELETE' && !page().textContent?.includes('Lab two') && !connected.includes('lab'), 'removed')

  render(makeTransport(false)); await pause(400)
  assert(!page().textContent?.includes('Add provider'), 'a runtime without /providers shows no form')
  document.getElementById('results')!.textContent = 'PASS: add, test, save, edit and remove providers; saved keys stay hidden; older runtimes show nothing'
}
if (!location.search) void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
else document.getElementById('results')!.className = 'callout'
