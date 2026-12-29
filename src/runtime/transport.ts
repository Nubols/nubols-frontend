import { shareRemembered } from '#nubols/lib/remembered'
import { onAppResume } from './appResume'
export interface RuntimeStreamCallbacks<T> {
  onEvent: (event: T) => void
  onDone?: () => void
  onError: (error: Error) => void
}

export interface RuntimeStreamOptions<T> extends RuntimeStreamCallbacks<T> {
  init?: RequestInit
  /** Treat these statuses as a completed stream without trying to read a body. */
  completeStatuses?: readonly number[]
  onCompleteStatus?: (status: number) => void
}

export interface RuntimeReconnectOptions<T> extends RuntimeStreamCallbacks<T> {
  init?: RequestInit
  retryDelayMs?: number
  maxRetryDelayMs?: number
  retryBackoffFactor?: number
  /**
   * For a stream with a heartbeat: with nothing received for this long, also
   * while connecting, it ends with a `RuntimeSilentError` and is tried again.
   * A computer that is switched off or asleep refuses nothing, so waiting for
   * a failure could take forever.
   */
  silentAfterMs?: number
}

export class RuntimeSilentError extends Error {
  constructor() { super('The runtime stopped answering.') }
}

export interface RuntimeSubscription {
  cancel(): void
}

/**
 * Organization-neutral boundary between the shared runtime UI and Nubols.
 *
 * Implementations may talk directly to a local daemon, proxy through a cloud
 * gateway, or use an in-memory test double. Runtime components never need to
 * know the runtime's host, credentials, or routing scheme.
 */
export interface RuntimeTransport {
  request(path: string, init?: RequestInit): Promise<Response>
  stream<T>(path: string, options: RuntimeStreamOptions<T>): RuntimeSubscription
  reconnectingStream<T>(path: string, options: RuntimeReconnectOptions<T>): RuntimeSubscription
}

export interface HttpRuntimeTransportOptions {
  headers?: HeadersInit
  credentials?: RequestCredentials
  fetch?: typeof globalThis.fetch
}

export interface LocalRuntimeTransportOptions {
  origin?: string
  token?: string
  fetch?: typeof globalThis.fetch
}

function runtimeError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

function joinUrl(baseUrl: string, path: string): string {
  const base = baseUrl.replace(/\/$/, '')
  const suffix = path.startsWith('/') ? path : `/${path}`
  return `${base}${suffix}`
}

async function consumeSse<T>(
  response: Response,
  onEvent: (event: T) => void,
  onReceived?: () => void,
): Promise<void> {
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`)

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const consumeLine = (line: string): boolean => {
    if (!line.startsWith('data: ')) return false
    const payload = line.slice(6).trim()
    if (payload === '[DONE]') return true
    if (!payload) return false
    let event: T
    try { event = JSON.parse(payload) as T } catch { return false }
    onEvent(event)
    return false
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      onReceived?.()
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (consumeLine(line)) return
      }
    }

    buffer += decoder.decode()
    if (buffer) consumeLine(buffer)
  } finally {
    try { await reader.cancel() } finally { reader.releaseLock() }
  }
}

export function createHttpRuntimeTransport(
  baseUrl = '/api',
  defaults: HttpRuntimeTransportOptions = {},
): RuntimeTransport {
  const request = (path: string, init?: RequestInit) => {
    const headers = new Headers(defaults.headers)
    new Headers(init?.headers).forEach((value, key) => headers.set(key, value))
    return (defaults.fetch ?? globalThis.fetch)(joinUrl(baseUrl, path), {
      credentials: defaults.credentials,
      ...init,
      headers,
    })
  }

  const stream = <T>(path: string, options: RuntimeStreamOptions<T>, onReceived?: () => void): RuntimeSubscription => {
    const controller = new AbortController()
    request(path, { ...options.init, signal: controller.signal })
      .then(async response => {
        if (controller.signal.aborted) {
          await response.body?.cancel()
          return
        }
        if (options.completeStatuses?.includes(response.status)) {
          options.onCompleteStatus?.(response.status)
          return
        }
        await consumeSse<T>(response, event => {
          if (!controller.signal.aborted) options.onEvent(event)
        }, onReceived)
        if (!controller.signal.aborted) options.onDone?.()
      })
      .catch(error => {
        if (!controller.signal.aborted) options.onError(runtimeError(error))
      })
    return { cancel: () => controller.abort() }
  }

  const reconnectingStream = <T>(
    path: string,
    options: RuntimeReconnectOptions<T>,
  ): RuntimeSubscription => {
    let cancelled = false
    let active: RuntimeSubscription | null = null
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let failedAttempts = 0
    let silence: ReturnType<typeof setTimeout> | undefined

    const waitForSilence = () => {
      clearTimeout(silence)
      if (options.silentAfterMs === undefined) return
      silence = setTimeout(() => {
        active?.cancel()
        options.onError(new RuntimeSilentError())
        scheduleReconnect(true)
      }, options.silentAfterMs)
    }

    const scheduleReconnect = (failed: boolean) => {
      if (cancelled || retryTimer !== null) return
      if (failed) failedAttempts += 1
      const initialDelay = options.retryDelayMs ?? 1000
      const maximumDelay = options.maxRetryDelayMs ?? 30000
      const backoffFactor = options.retryBackoffFactor ?? 2
      const retryDelay = failed
        ? Math.min(
            maximumDelay,
            initialDelay * Math.pow(backoffFactor, Math.max(0, failedAttempts - 1)),
          )
        : initialDelay
      retryTimer = setTimeout(() => {
        retryTimer = null
        connect()
      }, retryDelay)
    }

    const connect = () => {
      if (cancelled) return
      waitForSilence()
      active = stream<T>(path, {
        init: options.init,
        onEvent: event => {
          failedAttempts = 0
          options.onEvent(event)
        },
        onDone: () => {
          clearTimeout(silence)
          options.onDone?.()
          scheduleReconnect(false)
        },
        onError: error => {
          clearTimeout(silence)
          options.onError(error)
          scheduleReconnect(true)
        },
      }, waitForSilence)
    }

    connect()
    // A suspended app's connection may be dead without failing: start over.
    const stopListening = onAppResume(() => {
      if (cancelled) return
      active?.cancel()
      if (retryTimer !== null) clearTimeout(retryTimer)
      retryTimer = null
      failedAttempts = 0
      connect()
    })
    return {
      cancel: () => {
        cancelled = true
        stopListening()
        clearTimeout(silence)
        active?.cancel()
        if (retryTimer !== null) clearTimeout(retryTimer)
      },
    }
  }

  return { request, stream: (path, options) => stream(path, options), reconnectingStream }
}

/** Transport used by standalone browser and desktop shells. */
export function createLocalRuntimeTransport(
  options: LocalRuntimeTransportOptions = {},
): RuntimeTransport {
  return createHttpRuntimeTransport(options.origin ?? '/api', {
    headers: options.token
      ? { Authorization: `Bearer ${options.token}` }
      : undefined,
    fetch: options.fetch,
  })
}

/**
 * A transport for a runtime that is still starting. Requests and streams wait
 * until `ready` gives the runtime's transport, then go to it; a request whose
 * signal aborts while it waits rejects as aborted. If `ready` rejects, every
 * waiting and later request rejects with its error.
 *
 * A host can mount the workspace at once on this transport: the workspace
 * shows its loading skeletons while the runtime starts, and fills in when it
 * is up, with nothing to swap.
 */
export function createDeferredRuntimeTransport(ready: Promise<RuntimeTransport>): RuntimeTransport {
  const aborted = (signal: AbortSignal) => signal.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError')
  const waitFor = (signal?: AbortSignal | null) => new Promise<RuntimeTransport>((resolve, reject) => {
    if (signal?.aborted) return reject(aborted(signal))
    const abort = () => reject(aborted(signal!))
    signal?.addEventListener('abort', abort, { once: true })
    ready.then(resolve, reject).finally(() => signal?.removeEventListener('abort', abort))
  })
  const subscribe = (open: (transport: RuntimeTransport) => RuntimeSubscription, onError: (error: Error) => void): RuntimeSubscription => {
    let cancelled = false
    let subscription: RuntimeSubscription | null = null
    ready.then(
      transport => { if (!cancelled) subscription = open(transport) },
      error => { if (!cancelled) onError(runtimeError(error)) },
    )
    return { cancel: () => { cancelled = true; subscription?.cancel() } }
  }
  const deferred: RuntimeTransport = {
    request: async (path, init) => (await waitFor(init?.signal)).request(path, init),
    stream: (path, options) => subscribe(transport => transport.stream(path, options), options.onError),
    reconnectingStream: (path, options) => subscribe(transport => transport.reconnectingStream(path, options), options.onError),
  }
  ready.then(transport => shareRemembered(deferred, transport), () => { /* each request says it */ })
  return deferred
}
