/**
 * End-to-end harness: a real `nubols --serve` runtime answered by a scripted
 * model server (see fakeModel.ts), the dev page pointed at it, and, for the
 * automated tests, headless Chrome driven over the DevTools protocol.
 *
 * Needs NUBOLS_BIN (the nubols binary). Tests also need Chrome (CHROME_BIN,
 * default google-chrome). `bun run playground` starts it for manual testing;
 * `bun run test:e2e` runs the automated tests.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createServer, type AddressInfo } from 'node:net'
import type { Subprocess } from 'bun'

export type ModelMessage = { role: string; content?: unknown; name?: string; id?: string }
export type ModelRequest = { system?: string; messages: ModelMessage[] }
/** One model step: events streamed one by one, each after its delay. */
export type ModelStep = { event: Record<string, unknown>; delayMs?: number }[]
export type Script = (request: ModelRequest) => ModelStep

/** A port nothing listens on: the OS picks one for a moment, then frees it. */
const freePort = () => new Promise<number>((done, fail) => {
  const server = createServer()
  server.once('error', fail)
  server.listen(0, '127.0.0.1', () => {
    const port = (server.address() as AddressInfo).port
    server.close(() => done(port))
  })
})

/** fetch that gives up, so a wait never hangs on one request. */
const probe = (url: string, init?: RequestInit) => fetch(url, { ...init, signal: AbortSignal.timeout(2000) })

const debug = (message: string) => { if (process.env.NUBOLS_E2E_DEBUG) console.error('[e2e]', message) }
export const sleep = (ms: number) => new Promise(done => setTimeout(done, ms))

export async function waitFor<T>(what: string, check: () => T | Promise<T>, timeoutMs = 20_000): Promise<NonNullable<T>> {
  const deadline = Date.now() + timeoutMs
  let last: unknown
  while (Date.now() < deadline) {
    try {
      const value = await check()
      if (value) return value as NonNullable<T>
      last = value
    } catch (error) {
      last = error instanceof Error ? error.message : error
    }
    await sleep(100)
  }
  throw new Error(`Timed out waiting for ${what} (last: ${typeof last === 'string' ? last : JSON.stringify(last)})`)
}

export interface Harness {
  /** The runtime's HTTP API (authorized). */
  api: (path: string, body?: unknown) => Promise<Response>
  /** Fires the playground's webhook hook (`play`), which runs a turn in the default chat. */
  fireHook: (note?: string) => Promise<Response>
  /** Every request the model server received, oldest first. */
  requests: ModelRequest[]
  /** The dev page's URL, already authorized for the runtime. */
  url: string
  /** Headless Chrome on `url`; absent unless `browser` was asked for. */
  page?: Page
  close: () => Promise<void>
}

export interface Page {
  evaluate: <T = unknown>(expression: string) => Promise<T>
  goto: (path: string) => Promise<void>
  screenshot: (file: string) => Promise<void>
  /** Sends DevTools commands (Input.*, Emulation.*). */
  send: (method: string, params?: Record<string, unknown>) => Promise<{ result?: Record<string, unknown> }>
}

/** Files the scripted tool calls read and search. */
const WORKSPACE_FILES: Record<string, string> = {
  'README.md': '# Demo project\n\n## Setup\n\nRun `make`.\n\n## Usage\n\nStart the server.\n',
  'docs/guide.md': '# Guide\n\n## Install\n\nSteps.\n\n### Linux\n\nUse the script.\n',
  'src/server.ts': 'export function start(port: number) {\n  return `listening on ${port}`\n}\n',
  'src/client.ts': 'export async function call(url: string) {\n  return fetch(url)\n}\n',
}

export async function startHarness(script: Script, { browser = false, webPort: fixedWebPort, onWebExit }: { browser?: boolean; webPort?: number; onWebExit?: (code: number) => void } = {}): Promise<Harness> {
  const binary = process.env.NUBOLS_BIN
  if (!binary) throw new Error('Set NUBOLS_BIN to the nubols binary (for example ~/nubols-agent/nubols).')
  const home = mkdtempSync(join(tmpdir(), 'nubols-e2e-'))
  const workspace = join(home, 'project')
  const state = join(home, 'state')
  const processes: Subprocess[] = []
  const requests: ModelRequest[] = []
  for (const [path, text] of Object.entries(WORKSPACE_FILES)) {
    mkdirSync(dirname(join(workspace, path)), { recursive: true })
    writeFileSync(join(workspace, path), text)
  }

  // The model server speaks the runtime's test provider protocol: one SSE
  // response per step, ending in [DONE].
  const model = Bun.serve({
    port: 0,
    idleTimeout: 0,
    async fetch(request) {
      const body = await request.json() as ModelRequest
      // Title requests: the title is the start of the chat's first message.
      const titleAsk = body.messages.map(message => String(message.content ?? '')).find(content => content.startsWith('Name this chat'))
      if (titleAsk !== undefined) {
        const said = titleAsk.split('User message:\n').pop() ?? ''
        return stream([{ event: { type: 'text', content: said.slice(0, 40) || 'Playground chat' } }])
      }
      requests.push(body)
      return stream(script(body))
    },
  })

  const token = 'e2e-token'
  const runtimePort = await freePort()
  mkdirSync(join(state, 'agents'), { recursive: true })
  writeFileSync(join(state, 'config.json'), JSON.stringify({
    provider: 'mock', auto_summarize: false, url: `http://127.0.0.1:${model.port}/agent`,
  }))
  writeFileSync(join(state, 'agents', 'default.md'), '---\nmodel: mock-model\nsecurity_mode: full\n---\n')
  // One webhook hook: POST /webhook/play runs a turn in the default chat.
  writeFileSync(join(state, 'hooks.json'), JSON.stringify({
    hooks: [{ name: 'play', event: 'webhook', path: '/webhook/play', default: true, prompt: 'Webhook fired: {{note}}' }],
  }))
  const env: Record<string, string> = Object.fromEntries(Object.entries(process.env)
    .filter((entry): entry is [string, string] => !entry[0].startsWith('NUBOLS_') && entry[1] !== undefined))
  processes.push(Bun.spawn([resolve(binary), '--serve', '--workspace', workspace, '--nubols-dir', state], {
    cwd: workspace, stdout: 'ignore', stderr: 'ignore',
    env: { ...env, HOME: home, NUBOLS_MODELS_FETCH: '0', NUBOLS_HTTP_TOKEN: token, NUBOLS_HTTP_PORT: String(runtimePort) },
  }))
  const api = (path: string, body?: unknown) => fetch(`http://127.0.0.1:${runtimePort}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const fireHook = (note = 'from the playground') => api('/webhook/play', { note })
  debug(`runtime on ${runtimePort}, model on ${model.port}`)
  await waitFor('the runtime', async () => (await probe(`http://127.0.0.1:${runtimePort}/health/ready`, { headers: { Authorization: `Bearer ${token}` } })).ok)

  const webPort = fixedWebPort ?? await freePort()
  // Errors always show; its normal output only with NUBOLS_E2E_DEBUG.
  const vite = Bun.spawn([process.execPath, '--bun', './node_modules/.bin/vite', '--port', String(webPort), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'], {
    cwd: resolve(import.meta.dir, '../..'), stdout: process.env.NUBOLS_E2E_DEBUG ? 'inherit' : 'ignore', stderr: 'inherit',
    env: { ...process.env, NUBOLS_E2E_RUNTIME: `http://127.0.0.1:${runtimePort}` },
  })
  processes.push(vite)
  let closing = false
  void vite.exited.then(code => {
    if (closing) return
    console.error(`The web server stopped (exit code ${code}); the page at port ${webPort} is gone.`)
    if (onWebExit) onWebExit(code)
  })
  await waitFor('the dev server', async () => (await probe(`http://127.0.0.1:${webPort}/`)).ok, 60_000)
  const url = `http://127.0.0.1:${webPort}/?runtime=${token}`

  let page: Page | undefined
  if (browser) {
    const chromePort = await freePort()
    processes.push(Bun.spawn([process.env.CHROME_BIN ?? 'google-chrome', '--headless=new', `--remote-debugging-port=${chromePort}`,
      `--user-data-dir=${join(home, 'chrome')}`, '--no-first-run', '--disable-gpu', 'about:blank'], { stdout: 'ignore', stderr: 'ignore' }))
    const target = await waitFor('Chrome', async () =>
      ((await (await probe(`http://127.0.0.1:${chromePort}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[])
        .find(entry => entry.type === 'page'))
    page = await connect(target.webSocketDebuggerUrl, `http://127.0.0.1:${webPort}`, token)
  }

  return {
    api, fireHook, requests, url, page,
    close: async () => {
      closing = true
      model.stop(true)
      for (const child of processes) child.kill()
      await Promise.all(processes.map(child => child.exited))
      rmSync(home, { recursive: true, force: true })
    },
  }
}

function stream(step: ModelStep) {
  const encoder = new TextEncoder()
  return new Response(new ReadableStream({
    async start(controller) {
      try {
        for (const { event, delayMs } of step) {
          if (delayMs) await sleep(delayMs)
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      } catch {
        // The runtime stopped reading (the turn was stopped or steered).
      }
    },
  }), { headers: { 'Content-Type': 'text/event-stream' } })
}

async function connect(url: string, origin: string, token: string): Promise<Page> {
  const socket = new WebSocket(url)
  await new Promise(done => socket.addEventListener('open', done, { once: true }))
  let sequence = 0
  const pending = new Map<number, (value: { result?: Record<string, unknown> }) => void>()
  socket.addEventListener('message', event => {
    const data = JSON.parse(String(event.data))
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)!(data)
      pending.delete(data.id)
    }
  })
  const send = (method: string, params: Record<string, unknown> = {}) => new Promise<{ result?: Record<string, unknown> }>(done => {
    const id = ++sequence
    pending.set(id, done)
    socket.send(JSON.stringify({ id, method, params }))
  })
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  return {
    send,
    goto: async path => {
      const separator = path.includes('?') ? '&' : '?'
      await send('Page.navigate', { url: `${origin}${path}${separator}runtime=${token}` })
      await sleep(500)
    },
    evaluate: async <T,>(expression: string) => {
      const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
      const result = response.result as { result?: { value?: T }; exceptionDetails?: { text?: string; exception?: { description?: string } } } | undefined
      if (result?.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)
      return result?.result?.value as T
    },
    screenshot: async file => {
      const shot = await send('Page.captureScreenshot', { format: 'png' })
      await Bun.write(file, Buffer.from(String(shot.result?.data), 'base64'))
    },
  }
}
