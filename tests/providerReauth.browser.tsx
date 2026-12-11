// Serve with `bun run dev`, then open /tests/providerReauth.browser.html.
import { createRoot } from 'react-dom/client'
import { ProviderSettings } from '../src/components/workspace/ProviderSettings'
import type { RuntimeTransport } from '../src/runtime/transport'
import '../src/index.css'

// Connected ChatGPT, a saved OpenCode Go key, and a Firecrawl key from the environment.
const calls: string[] = []
const state = { opencode: true, firecrawlStored: false }
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
const transport = {
  request: async (route: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (method !== 'GET') calls.push(`${method} ${route}`)
    if (route === '/auth/chatgpt') return method === 'DELETE' ? new Response(null, { status: 204 }) : json({ authenticated: true })
    if (route === '/auth/claude') return json({ status: 'connected', authenticated: true })
    if (route === '/auth/opencode') {
      if (method === 'DELETE') state.opencode = false
      return method === 'DELETE' ? new Response(null, { status: 204 }) : json({ authenticated: state.opencode })
    }
    if (route === '/auth/openrouter') return json({ authenticated: false, stored: false })
    if (route === '/auth/ollama') return json({ available: true, base_url: 'http://localhost:11434/v1', models: 2 })
    if (route === '/auth/firecrawl') {
      if (method === 'POST') state.firecrawlStored = true
      if (method === 'DELETE') state.firecrawlStored = false
      return method === 'DELETE' ? new Response(null, { status: 204 }) : json({ authenticated: true, stored: state.firecrawlStored })
    }
    return json({ error: 'unexpected' }, 500)
  },
} as unknown as RuntimeTransport

const root = createRoot(document.getElementById('root')!)
const render = (activeTransport: RuntimeTransport) => root.render(<div className="mx-auto max-w-2xl p-6"><ProviderSettings transport={activeTransport} /></div>)
render(transport)

const pause = (ms = 150) => new Promise(resolve => setTimeout(resolve, ms))
const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const card = (title: string) => [...document.querySelectorAll<HTMLElement>('p')].find(p => p.textContent?.trim() === title)!.closest<HTMLElement>('[data-provider-row]')!
const button = (scope: HTMLElement, label: string) => [...scope.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.trim() === label)
const type = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

async function run() {
  await pause(400)
  // ChatGPT: connected shows Disconnect, which signs out; then Connect.
  const codex = card('Codex')
  assert(!button(codex, 'Reconnect'), 'no Reconnect: disconnect, then connect')
  button(codex, 'Disconnect')!.click(); await pause()
  assert(calls.includes('DELETE /auth/chatgpt') && button(codex, 'Connect'), 'Disconnect signs out of ChatGPT and offers Connect')
  assert(!calls.includes('POST /auth/chatgpt'), 'disconnecting never starts a ChatGPT sign-in')

  // OpenCode Go: a saved key is changed by disconnecting, then connecting with a new one.
  const opencode = card('OpenCode Go')
  assert(!button(opencode, 'Replace key'), 'no Replace key')
  button(opencode, 'Disconnect')!.click(); await pause(300)
  assert(calls.includes('DELETE /auth/opencode') && button(opencode, 'Connect'), 'Disconnect removes the key and offers Connect')
  button(opencode, 'Connect')!.click(); await pause()
  assert(opencode.querySelector('input[aria-label="OpenCode Go API key"]'), 'Connect opens the key form')

  // Firecrawl: an environment key is named; a saved key overrides it and can be disconnected.
  const firecrawl = card('Firecrawl')
  assert(firecrawl.textContent?.includes('NUBOLS_FIRECRAWL_API_KEY'), 'environment key source is shown')
  assert(!button(firecrawl, 'Disconnect'), 'an environment key cannot be disconnected here')
  button(firecrawl, 'Add key')!.click(); await pause()
  button(firecrawl, 'Add key')!.click(); await pause()
  type(firecrawl.querySelector<HTMLInputElement>('input[aria-label="Firecrawl API key"]')!, 'fc-browser-test')
  await pause()
  button(firecrawl, 'Save key')!.click(); await pause(300)
  assert(calls.includes('POST /auth/firecrawl') && button(firecrawl, 'Disconnect') && !button(firecrawl, 'Replace key'), 'a saved Firecrawl key can be disconnected')
  // OpenRouter offers Connect; Ollama reports the running server.
  assert(button(card('OpenRouter'), 'Connect'), 'OpenRouter can be connected')
  assert(card('Ollama').textContent?.includes('Running at http://localhost:11434/v1 with 2 models'), 'Ollama status is shown')
  // An obsolete transport may still deliver an already-queued response after abort.
  let finishOldRequest: (response: Response) => void = () => { throw new Error('old request did not start') }
  let oldSignal: AbortSignal | null | undefined
  const oldTransport: RuntimeTransport = {
    ...transport,
    request(route, init) {
      if (route !== '/auth/chatgpt') return transport.request(route, init)
      oldSignal = init?.signal
      return new Promise(resolve => { finishOldRequest = resolve })
    },
  }
  render(oldTransport); await pause()
  assert(oldSignal && !oldSignal.aborted, 'old status request started')
  render(transport); await pause()
  assert(oldSignal?.aborted, 'changing transport aborts old status request')
  assert(button(card('Codex'), 'Disconnect'), 'new transport reports ChatGPT connected')
  finishOldRequest(json({}, 404)); await pause()
  assert(button(card('Codex'), 'Disconnect'), 'late old 404 cannot overwrite current connection')
  assert(!card('Codex').textContent?.includes('Update the Nubols runtime'), 'late old 404 cannot display stale error')
  document.getElementById('results')!.textContent = 'PASS: disconnect then connect for ChatGPT and keys; environment keys; Firecrawl saved key; stale status response ignored'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.stack}` })
