import { settingsFieldClassName } from '../ui/settings-field'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ExternalLink, Eye, EyeOff, LogOut } from 'lucide-react'
import { Button } from '#nubols/components/ui/button'
import { Skeleton } from '#nubols/components/ui/skeleton'
import { Surface } from '#nubols/components/ui/surface'
import { ModelSourceIcon } from '#nubols/components/ui/model-icon'
import { fieldControlVariants } from '../ui/form-variants'
import { cn } from '#nubols/lib/utils'
import type { RuntimeTransport } from '#nubols/runtime/transport'
import { openExternalLink, openExternalUrl } from '#nubols/lib/externalLink'
import { getRuntimeHostServices, type RuntimeHostServices } from '#nubols/runtime/hostServices'
import { TooltipProvider } from '../ui/tooltip'

export interface ProviderSettingsProps {
  transport: RuntimeTransport
  environment?: 'local' | 'remote'
  providerHostServices?: Pick<RuntimeHostServices, 'claudeSetup' | 'claudeEnvironmentLabel'>
  appearance?: 'settings' | 'setup'
  /** Called after a provider transitions to connected (e.g. to refresh models). */
  onProviderConnected?: () => void
  onConnectionsChange?: (providers: string[]) => void
}

interface ChatGptFlow {
  flowId: string
  authorizationUrl: string
}

type ChatGptState =
  | 'unavailable'
  | 'checking'
  | 'disconnected'
  | 'starting'
  | 'pending'
  | 'connected'
  | 'error'

type ClaudeState = 'checking' | 'unavailable' | 'missing' | 'signed_out' | 'connected' | 'error'

async function readClaudeState(transport: RuntimeTransport, signal?: AbortSignal): Promise<ClaudeState> {
  const response = await transport.request('/auth/claude?refresh=1', { signal })
  if (response.status === 404) return 'unavailable'
  if (!response.ok) throw new Error('Could not check Claude Code')
  const { status } = await response.json() as { status?: string }
  if (status === 'unavailable' || status === 'missing' || status === 'signed_out' || status === 'connected')
    return status
  return 'error'
}

async function readAntigravityState(transport: RuntimeTransport, signal?: AbortSignal): Promise<ClaudeState> {
  const response = await transport.request('/auth/antigravity?refresh=1', { signal })
  if (response.status === 404) return 'unavailable'
  if (!response.ok) throw new Error('Could not check Antigravity')
  const { status } = await response.json() as { status?: string }
  if (status === 'unavailable' || status === 'missing' || status === 'signed_out' || status === 'connected')
    return status
  return 'error'
}

/** A provider's status still loading: its usual action (Connect) as a skeleton. */
function ProviderActionSkeleton() {
  return (
    <Skeleton label="Loading provider status">
      <Button size="small" variant="secondary">Connect</Button>
    </Skeleton>
  )
}

function ConnectedBadge() {
  return (
    <span className="flex h-(--control-height-sm) items-center gap-1.5 pr-1 mobile-secondary text-ui-sm text-[var(--color-status-success)]">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--color-status-success)]" />
      Connected
    </span>
  )
}

/**
 * One provider. In Settings it is a flat row between hairlines; in the
 * welcome setup, which has no page around it, a framed card.
 */
function ProviderFrame({ appearance, children }: { appearance: 'settings' | 'setup'; children: ReactNode }) {
  if (appearance === 'setup') {
    return <Surface data-provider-row bordered variant="settings" density="compact" radius="surface" className="!bg-[var(--color-surface-field)] p-4">{children}</Surface>
  }
  return <div data-provider-row className="py-4">{children}</div>
}

/**
 * Asks before replacing an existing sign-in, like the TUI's /auth. "Keep
 * current" is focused, so Enter or Escape keeps it; cancelling a later step
 * never removes the existing credential either.
 */
function ReauthConfirm({ message, confirmLabel, onKeep, onConfirm }: {
  message: string
  confirmLabel: string
  onKeep: () => void
  onConfirm: () => void
}) {
  return (
    <div
      role="alertdialog"
      aria-label={message}
      onKeyDown={event => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        onKeep()
      }}
      className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-3"
    >
      <p className="text-ui-xs leading-5 text-[var(--color-text-muted)]">{message}</p>
      <div className="flex items-center gap-2">
        <Button size="small" variant="secondary" autoFocus onClick={onKeep}>
          Keep current
        </Button>
        <Button size="small" variant="secondary" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </div>
  )
}

interface ApiKeyStatus {
  authenticated?: boolean
  /** Saved through the runtime. Absent on routes that cannot tell, such as OpenCode Go. */
  stored?: boolean
}

/**
 * One card for providers connected with an API key (OpenCode Go, Firecrawl).
 * The runtime stores the key beneath NUBOLS_DIR/oauth and never returns it.
 * A key saved here takes priority over the provider's environment variable.
 */
function ApiKeyProviderCard({
  transport,
  route,
  title,
  icon,
  description,
  placeholder,
  keyLabel,
  environmentVariable,
  appearance,
  hideWhenUnsupported = false,
  onChanged,
  onConnectedChange,
}: {
  transport: RuntimeTransport
  route: string
  title: string
  icon: ReactNode
  description: (setError: (message: string) => void) => ReactNode
  placeholder: string
  keyLabel: string
  /** Shown when the runtime reports a key that was not saved here. */
  environmentVariable?: string
  appearance: 'settings' | 'setup'
  hideWhenUnsupported?: boolean
  onChanged?: () => void
  onConnectedChange?: (connected: boolean) => void
}) {
  const [status, setStatus] = useState<'checking' | 'ready' | 'unsupported'>('checking')
  const [connected, setConnected] = useState(false)
  const [stored, setStored] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [key, setKey] = useState('')
  const [showKey, setShowKey] = useState(false)

  useEffect(() => {
    onConnectedChange?.(connected)
  }, [connected, onConnectedChange])

  const read = useCallback(async (signal?: AbortSignal): Promise<ApiKeyStatus | null> => {
    const response = await transport.request(route, { signal })
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`Could not read ${title} status`)
    return await response.json() as ApiKeyStatus
  }, [transport, route, title])

  useEffect(() => {
    const controller = new AbortController()
    void read(controller.signal)
      .then(payload => {
        if (controller.signal.aborted) return
        if (!payload) {
          setStatus('unsupported')
          return
        }
        setConnected(Boolean(payload.authenticated))
        setStored(payload.stored ?? Boolean(payload.authenticated))
        setStatus('ready')
      })
      .catch(reason => {
        if (controller.signal.aborted) return
        setError(reason instanceof Error ? reason.message : `${title} status failed`)
        setStatus('ready')
      })
    return () => controller.abort()
  }, [read, title])

  const closeForm = () => {
    setEditing(false)
    setConfirming(false)
    setKey('')
  }

  const save = async () => {
    const apiKey = key.trim()
    if (!apiKey) return
    setError('')
    setSaving(true)
    try {
      const response = await transport.request(route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: apiKey }),
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null
        throw new Error(payload?.error || `${title} save failed (${response.status})`)
      }
      setConnected(true)
      setStored(true)
      closeForm()
      onChanged?.()
    } catch (reason) {
      // A failed replacement leaves the previous key in place.
      setError(reason instanceof Error ? reason.message : `${title} save failed`)
    } finally {
      setSaving(false)
    }
  }

  const disconnect = async () => {
    setError('')
    try {
      const response = await transport.request(route, { method: 'DELETE' })
      if (!response.ok) throw new Error(`Could not disconnect ${title}`)
      // An environment key can remain active after the saved key is removed.
      const payload = await read()
      setConnected(Boolean(payload?.authenticated))
      setStored(false)
      closeForm()
      onChanged?.()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `${title} disconnect failed`)
    }
  }

  if (status === 'unsupported' && hideWhenUnsupported) return null
  const fromEnvironment = connected && !stored && environmentVariable
  return (
    <ProviderFrame appearance={appearance}>
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-ui-md font-medium text-[var(--color-text-primary)]">
            {icon}
            {title}
          </p>
          <p className="mt-1 mobile-secondary text-ui-sm leading-5 text-[var(--color-text-muted)]">
            {description(setError)}
            {fromEnvironment ? <> Using <code>{environmentVariable}</code> from the environment.</> : null}
          </p>
        </div>
        {status === 'checking' ? <ProviderActionSkeleton /> : connected ? (
          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <ConnectedBadge />
            {/* A saved key is changed by disconnecting and connecting again; a key
                from the environment cannot be removed here, only overridden. */}
            {!stored && !editing && !confirming && (
              <Button size="small" variant="secondary" className="shrink-0" onClick={() => setConfirming(true)}>
                Add key
              </Button>
            )}
            {stored && (
              <Button size="small" variant="secondary" onClick={() => { void disconnect() }} className="shrink-0">
                <LogOut size={13} />
                Disconnect
              </Button>
            )}
          </div>
        ) : (
          <Button size="small" variant="secondary" className="shrink-0" onClick={() => (editing ? closeForm() : setEditing(true))}>
            {editing ? 'Cancel' : 'Connect'}
          </Button>
        )}
      </div>
      {confirming && (
        <ReauthConfirm
          message={`${title} already uses a key from the environment. Save a key here to use it instead?`}
          confirmLabel="Add key"
          onKeep={() => setConfirming(false)}
          onConfirm={() => { setConfirming(false); setEditing(true) }}
        />
      )}
      {editing && (
        <form
          className="mt-3 flex w-full min-w-0 flex-wrap items-center gap-2 border-t border-[var(--color-border-subtle)] pt-3"
          onSubmit={event => {
            event.preventDefault()
            void save()
          }}
        >
          <input
            type={showKey ? 'text' : 'password'}
            value={key}
            onChange={event => setKey(event.target.value)}
            placeholder={placeholder}
            aria-label={keyLabel}
            spellCheck={false}
            autoComplete="off"
            className={cn(appearance === 'setup' ? fieldControlVariants({ size: 'default' }) : settingsFieldClassName, 'h-(--control-height-sm) min-w-24 flex-1 font-mono text-ui-xs')}
          />
          <button
            type="button"
            onClick={() => setShowKey(show => !show)}
            aria-label={showKey ? 'Hide API key' : 'Show API key'}
            className={cn(
              'flex size-(--control-height-sm) shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-surface-field)] text-[var(--color-text-muted)] transition hover:bg-[var(--color-surface-field-focus)] hover:text-[var(--color-text-primary)]',
              key && 'text-[var(--color-text-primary)]',
            )}
          >
            {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
          {connected && (
            <Button size="small" type="button" variant="secondary" className="shrink-0" onClick={closeForm}>
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            variant="secondary"
            size="small"
            disabled={saving || !key.trim()}
            className="shrink-0"
          >
            {saving ? 'Connecting…' : connected ? 'Save key' : 'Connect'}
          </Button>
        </form>
      )}
      {error && (
        <p className="mt-2 text-ui-2xs leading-4 text-[var(--color-status-danger)]">{error}</p>
      )}
    </ProviderFrame>
  )
}

interface OllamaStatus {
  available?: boolean
  base_url?: string
  models?: number
  error?: string
}

/**
 * Ollama has no sign-in: the runtime reports whether its server answers and
 * how many models it serves. Hidden on runtimes without /auth/ollama.
 */
function OllamaCard({ transport, appearance, onAvailableChange, onChanged }: {
  transport: RuntimeTransport
  appearance: 'settings' | 'setup'
  onAvailableChange?: (available: boolean) => void
  onChanged?: () => void
}) {
  const [status, setStatus] = useState<OllamaStatus | 'checking' | 'unsupported' | 'failed'>('checking')

  const check = useCallback(async (signal?: AbortSignal) => {
    const response = await transport.request('/auth/ollama', { signal })
    if (response.status === 404) return 'unsupported' as const
    if (!response.ok) throw new Error('Could not check Ollama')
    return await response.json() as OllamaStatus
  }, [transport])

  useEffect(() => {
    const controller = new AbortController()
    void check(controller.signal)
      .then(next => { if (!controller.signal.aborted) setStatus(next) })
      .catch(() => { if (!controller.signal.aborted) setStatus('failed') })
    return () => controller.abort()
  }, [check])

  const available = typeof status === 'object' && Boolean(status.available)
  useEffect(() => {
    onAvailableChange?.(available)
  }, [available, onAvailableChange])

  if (status === 'unsupported') return null
  const recheck = async () => {
    setStatus('checking')
    try {
      setStatus(await check(AbortSignal.timeout(10000)))
      onChanged?.()
    } catch {
      setStatus('failed')
    }
  }
  const detail = typeof status !== 'object' ? null : status.available
    ? `Running at ${status.base_url} with ${status.models} ${status.models === 1 ? 'model' : 'models'}.`
    : status.error
      ? `Ollama at ${status.base_url} did not list models: ${status.error}`
      : null
  return (
    <ProviderFrame appearance={appearance}>
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-ui-md font-medium text-[var(--color-text-primary)]">
            <ModelSourceIcon model="ollama" provider="ollama" />
            Ollama
          </p>
          <p className="mt-1 mobile-secondary text-ui-sm leading-5 text-[var(--color-text-muted)]">
            {detail ?? (status === 'failed'
              ? 'Could not check Ollama.'
              : <>Local models, free to run. Start the server with <code>ollama serve</code> where Nubols runs.</>)}
          </p>
        </div>
        {status === 'checking' ? <ProviderActionSkeleton /> : (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {available && <ConnectedBadge />}
            <Button size="small" variant="secondary" onClick={() => { void recheck() }}>
              {available ? 'Check connection' : 'Verify connection'}
            </Button>
          </div>
        )}
      </div>
    </ProviderFrame>
  )
}

/**
 * Organization-neutral provider connection panel. Talks to the runtime through
 * the neutral /auth/chatgpt, /auth/claude, /auth/opencode, /auth/openrouter, /auth/ollama and
 * /auth/firecrawl endpoints, which a local
 * standalone shell or the authenticated cloud gateway can both serve.
 * Provider credentials are persisted by the runtime (NUBOLS_DIR/oauth) and
 * existing stored credentials are never returned to this panel. A new API
 * key is submitted to the runtime and cleared from the form after saving.
 */
export function ProviderSettings({
  transport,
  environment = 'local',
  providerHostServices,
  onProviderConnected,
  onConnectionsChange,
  appearance = 'settings',
}: ProviderSettingsProps) {
  const [callbackUrl, setCallbackUrl] = useState('')
  const [submittingCallback, setSubmittingCallback] = useState(false)
  const [chatGptState, setChatGptState] = useState<ChatGptState>('checking')
  const [chatGptError, setChatGptError] = useState('')
  const [chatGptFlow, setChatGptFlow] = useState<ChatGptFlow | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void transport.request('/auth/chatgpt', { signal: controller.signal })
      .then(async response => {
        if (controller.signal.aborted) return
        if (response.status === 404) {
          setChatGptError('Update the Nubols runtime to connect with ChatGPT.')
          setChatGptState('unavailable')
          return
        }
        if (!response.ok) throw new Error('Could not read ChatGPT connection status')
        const payload = await response.json() as { authenticated?: boolean; available?: boolean; message?: string }
        if (controller.signal.aborted) return
        if (payload.available === false) {
          setChatGptError(payload.message || 'ChatGPT sign-in is unavailable in this workspace.')
          setChatGptState('unavailable')
        } else {
          setChatGptState(payload.authenticated ? 'connected' : 'disconnected')
        }
      })
      .catch(error => {
        if (controller.signal.aborted) return
        setChatGptError(error instanceof Error ? error.message : 'ChatGPT status failed')
        setChatGptState('error')
      })
    return () => controller.abort()
  }, [transport])

  useEffect(() => {
    if (!chatGptFlow) return
    const controller = new AbortController()
    const route = `/auth/chatgpt/${encodeURIComponent(chatGptFlow.flowId)}`
    let timeout = 0
    const poll = async () => {
      try {
        const response = await transport.request(route, { signal: controller.signal })
        if (!response.ok) throw new Error('Could not check ChatGPT sign-in')
        const payload = await response.json() as { status?: string; message?: string }
        if (controller.signal.aborted) return
        if (payload.status === 'complete') {
          setChatGptState('connected')
          setChatGptError('')
          setChatGptFlow(null); setCallbackUrl('')
          onProviderConnected?.()
          return
        }
        if (payload.status !== 'pending') throw new Error(payload.message || 'ChatGPT sign-in failed')
        timeout = window.setTimeout(() => { void poll() }, 1000)
      } catch (error) {
        if (controller.signal.aborted) return
        setChatGptError(error instanceof Error ? error.message : 'Could not check ChatGPT sign-in')
        setChatGptState('error')
        setChatGptFlow(null); setCallbackUrl('')
      }
    }
    timeout = window.setTimeout(() => { void poll() }, 1000)
    return () => {
      controller.abort()
      window.clearTimeout(timeout)
    }
  }, [chatGptFlow, onProviderConnected, transport])

  const disconnectChatGpt = useCallback(async () => {
    setChatGptError('')
    try {
      const response = await transport.request('/auth/chatgpt', { method: 'DELETE' })
      if (response.status === 404 || response.status === 405) throw new Error('This runtime cannot disconnect ChatGPT. Update Nubols and try again.')
      if (!response.ok) throw new Error('Could not disconnect ChatGPT')
      setChatGptState('disconnected')
      onProviderConnected?.()
    } catch (reason) {
      setChatGptError(reason instanceof Error ? reason.message : 'Could not disconnect ChatGPT')
    }
  }, [transport, onProviderConnected])

  const startChatGptLogin = useCallback(async () => {
    setChatGptError('')
    setChatGptState('starting')
    setCallbackUrl('')
    try {
      const response = await transport.request('/auth/chatgpt', {
        method: 'POST',
        signal: AbortSignal.timeout(15000),
      })
      const payload = await response.json() as { flow_id?: string; authorization_url?: string; callback_supported?: boolean; error?: string }
      if (!response.ok || !payload.flow_id || !payload.authorization_url) {
        throw new Error(payload.error || 'Could not start ChatGPT sign-in')
      }
      if (environment === 'remote' && !payload.callback_supported) {
        await transport.request(`/auth/chatgpt/${encodeURIComponent(payload.flow_id)}`, { method: 'DELETE' })
        throw new Error('Restart your operator to update Nubols before signing in remotely.')
      }
      const url = new URL(payload.authorization_url)
      if (url.origin !== 'https://auth.openai.com' || url.pathname !== '/api/accounts/authorize') {
        throw new Error('The runtime returned an invalid ChatGPT sign-in link')
      }
      setChatGptFlow({ flowId: payload.flow_id, authorizationUrl: url.href })
      setChatGptState('pending')
      if (getRuntimeHostServices().interceptExternalLinks) {
        void openExternalUrl(url.href).catch(() => {
          setChatGptError('Open the sign-in link below to continue.')
        })
      }
    } catch (error) {
      setChatGptError(error instanceof Error ? error.message : 'ChatGPT sign-in failed')
      setChatGptState('error')
    }
  }, [transport, environment])

  const cancelChatGptLogin = useCallback(async () => {
    if (!chatGptFlow) return
    try {
      const response = await transport.request(`/auth/chatgpt/${encodeURIComponent(chatGptFlow.flowId)}`, { method: 'DELETE' })
      if (!response.ok) throw new Error('Could not cancel ChatGPT sign-in')
      const status = await transport.request('/auth/chatgpt')
      if (!status.ok) throw new Error('Could not read ChatGPT connection status')
      const payload = await status.json() as { authenticated?: boolean }
      setChatGptFlow(null); setCallbackUrl('')
      setChatGptError('')
      setChatGptState(payload.authenticated ? 'connected' : 'disconnected')
    } catch (error) {
      setChatGptError(error instanceof Error ? error.message : 'Could not cancel ChatGPT sign-in')
    }
  }, [chatGptFlow, transport])

  const [claudeState, setClaudeState] = useState<ClaudeState>('checking')
  const [claudeAction, setClaudeAction] = useState<'install' | 'login' | null>(null)
  const [claudeError, setClaudeError] = useState('')
  const [claudeAttempt, setClaudeAttempt] = useState(0)
  const [claudeSetupState, setClaudeSetupState] = useState<'running' | 'checking' | 'done' | 'failed'>('running')
  const ClaudeSetup = providerHostServices?.claudeSetup ?? getRuntimeHostServices().claudeSetup
  const claudeEnvironment = providerHostServices?.claudeEnvironmentLabel ?? getRuntimeHostServices().claudeEnvironmentLabel ?? 'the environment where Nubols runs'
  useEffect(() => {
    const controller = new AbortController()
    void readClaudeState(transport, controller.signal)
      .then(state => {
        if (!controller.signal.aborted) setClaudeState(state)
      })
      .catch(() => {
        if (!controller.signal.aborted) setClaudeState('error')
      })
    return () => controller.abort()
  }, [transport])

  const checkClaude = useCallback(async () => {
    setClaudeError('')
    setClaudeState('checking')
    try {
      const state = await readClaudeState(transport, AbortSignal.timeout(10000))
      setClaudeState(state)
      if (state === 'connected') onProviderConnected?.()
      return state
    } catch {
      setClaudeState('error')
      return 'error' as const
    }
  }, [transport, onProviderConnected])

  const finishClaudeSetup = useCallback(async (result: { code?: number | null; reason?: string | null; error?: string }) => {
    setClaudeSetupState('checking')
    const state = await checkClaude()
    const successful = claudeAction === 'install' ? state === 'signed_out' || state === 'connected' : state === 'connected'
    if (successful && !result.error && result.reason !== 'timed_out' && (result.code == null || result.code === 0)) { setClaudeSetupState('done'); return }
    setClaudeSetupState('failed')
    const error = result.reason === 'timed_out' ? 'Claude setup timed out. You can retry.'
      : result.error ?? (result.code != null && result.code !== 0
        ? `Claude setup exited with code ${result.code}. Review the output below and retry.`
        : claudeAction === 'install' ? 'Installation finished, but Claude Code could not be detected. Review the output below.'
        : 'Sign-in did not complete. Review the output below and retry.')
    setClaudeError(error)
  }, [checkClaude, claudeAction])

  const submitCallback = async () => {
    if (!chatGptFlow || !callbackUrl.trim() || submittingCallback) return
    const url = callbackUrl.trim()
    setCallbackUrl('')
    setSubmittingCallback(true)
    setChatGptError('')
    try {
      const response = await transport.request(`/auth/chatgpt/${encodeURIComponent(chatGptFlow.flowId)}/callback`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_url: url }), signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null
        throw new Error(result?.error || 'Could not complete sign-in. Try again or start a new sign-in.')
      }
    } catch (error) {
      setChatGptError(error instanceof Error ? error.message : 'Could not complete sign-in.')
    } finally { setSubmittingCallback(false) }
  }

  const [antigravityState, setAntigravityState] = useState<ClaudeState>('checking')
  useEffect(() => {
    const controller = new AbortController()
    void readAntigravityState(transport, controller.signal)
      .then(state => {
        if (!controller.signal.aborted) setAntigravityState(state)
      })
      .catch(() => {
        if (!controller.signal.aborted) setAntigravityState('error')
      })
    return () => controller.abort()
  }, [transport])

  const checkAntigravity = useCallback(async () => {
    setAntigravityState('checking')
    try {
      const state = await readAntigravityState(transport, AbortSignal.timeout(15000))
      setAntigravityState(state)
      if (state === 'connected') onProviderConnected?.()
      return state
    } catch {
      setAntigravityState('error')
      return 'error' as const
    }
  }, [transport, onProviderConnected])

  // API-key providers report their own state; only model providers feed onConnectionsChange.
  const [opencodeConnected, setOpenCodeConnected] = useState(false)
  const [openrouterConnected, setOpenRouterConnected] = useState(false)
  const [ollamaConnected, setOllamaConnected] = useState(false)

  useEffect(() => {
    onConnectionsChange?.([
      ...(chatGptState === 'connected' ? ['openai-chatgpt'] : []),
      ...(claudeState === 'connected' ? ['claude-agent'] : []),
      ...(antigravityState === 'connected' ? ['antigravity'] : []),
      ...(opencodeConnected ? ['opencode-go'] : []),
      ...(openrouterConnected ? ['openrouter'] : []),
      ...(ollamaConnected ? ['ollama'] : []),
    ])
  }, [chatGptState, claudeState, antigravityState, opencodeConnected, openrouterConnected, ollamaConnected, onConnectionsChange])

  return (
    <TooltipProvider delayDuration={250}><div className={appearance === 'setup' ? 'space-y-3' : 'divide-y divide-[var(--color-border-subtle)]'}>
      {/* Codex */}
      <ProviderFrame appearance={appearance}>
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-ui-md font-medium text-[var(--color-text-primary)]">
              <ModelSourceIcon model="codex" provider="codex" />
              Codex
            </p>
            <p className="mt-1 mobile-secondary text-ui-sm leading-5 text-[var(--color-text-muted)]">
              Use your ChatGPT plan to run OpenAI models in Nubols.
            </p>
          </div>
          {chatGptState === 'checking' ? <ProviderActionSkeleton /> : chatGptState === 'connected' ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
              <ConnectedBadge />
              <Button size="small" variant="secondary" onClick={() => { void disconnectChatGpt() }}>
                <LogOut size={13} />
                Disconnect
              </Button>
            </div>
          ) : chatGptState !== 'pending' && chatGptState !== 'unavailable' ? (
            <Button
              variant="secondary"
              disabled={chatGptState === 'starting'}
              onClick={() => { void startChatGptLogin() }}
              className="h-(--control-height-sm) shrink-0"
            >
              {chatGptState === 'starting' ? 'Starting…' : 'Connect'}
            </Button>
          ) : null}
        </div>
        {chatGptFlow && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-3">
            <p role="status" className="text-ui-xs leading-5 text-[var(--color-text-muted)]">
              {environment === 'remote'
                ? 'Open the sign-in link on your computer. If it ends at a localhost connection error, copy that full URL and paste it below.'
                : 'Finish signing in in a browser on the same machine as Nubols.'}
            </p>
            <div className="flex items-center gap-2">
              <Button size="small" variant="secondary" onClick={() => { void cancelChatGptLogin() }}>
                Cancel
              </Button>
              <a
                href={chatGptFlow.authorizationUrl}
                onClick={event => openExternalLink(event, setChatGptError)}
                target="_blank"
                rel="noreferrer"
                className="flex h-(--control-height-sm) items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--color-control-glass)] px-3 text-ui-xs font-medium text-[var(--color-text-primary)] transition hover:bg-[var(--color-control-glass-hover)]"
              >
                Open sign-in
                <ExternalLink size={12} />
              </a>
            </div>
          </div>
        )}
        {chatGptFlow && environment === 'remote' && (
          <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); void submitCallback() }}>
            <label className="min-w-0 flex-1 text-ui-xs text-[var(--color-text-muted)]">
              Callback URL
              <input aria-label="ChatGPT callback URL" type="password" autoComplete="off" spellCheck={false}
                maxLength={8192} value={callbackUrl} onChange={event => setCallbackUrl(event.target.value)}
                placeholder="http://127.0.0.1:…/auth/callback?…" className={cn(settingsFieldClassName, 'mt-1 w-full')} />
            </label>
            <Button size="small" type="submit" variant="secondary" disabled={submittingCallback || !callbackUrl.trim()}>
              {submittingCallback ? 'Verifying…' : 'Complete sign-in'}
            </Button>
          </form>
        )}
        {chatGptError && (
          <p className="mt-2 text-ui-2xs leading-4 text-[var(--color-status-danger)]">{chatGptError}</p>
        )}
      </ProviderFrame>

      {claudeState !== 'unavailable' && (
        <ProviderFrame appearance={appearance}>
          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-ui-md font-medium text-[var(--color-text-primary)]">
                <ModelSourceIcon model="claude" provider="claude-agent" />
                Claude Code
              </p>
              <p className="mt-1 mobile-secondary text-ui-sm leading-5 text-[var(--color-text-muted)]">
                {claudeAction && claudeSetupState === 'done' ? (claudeAction === 'install' ? 'Claude Code is installed.' : 'Claude Code is connected.')
                  : claudeAction && claudeError ? 'Setup stopped. Review the output below or retry.'
                  : claudeAction === 'install' ? 'Installing the official Claude Code CLI…'
                  : claudeAction === 'login' ? 'Complete Claude’s sign-in below. Your credentials stay with Claude Code.'
                  : claudeState === 'missing' ? `Install Claude Code in ${claudeEnvironment} to use it with Nubols.`
                  : claudeState === 'signed_out' ? `Claude Code is installed in ${claudeEnvironment}. Sign in to connect it.`
                  : claudeState === 'error' ? 'Could not check Claude Code. Retry or open setup help.'
                  : `Use the Claude Code sign-in in ${claudeEnvironment}.`}
                {' '}<a href="https://code.claude.com/docs/en/setup" target="_blank" rel="noreferrer"
                  onClick={event => openExternalLink(event, setClaudeError)} className="underline underline-offset-2">Help</a>
              </p>
            </div>
            {claudeState === 'checking' && !claudeAction ? <ProviderActionSkeleton /> : (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {claudeState === 'connected' && <ConnectedBadge />}
                {!claudeAction && <Button size="small" type="button" variant="secondary" onClick={() => {
                  setClaudeError('')
                  setClaudeSetupState('running')
                  if (ClaudeSetup && claudeState === 'missing') setClaudeAction('install')
                  else if (ClaudeSetup && claudeState === 'signed_out') setClaudeAction('login')
                  else void checkClaude()
                }}>
                  {ClaudeSetup && claudeState === 'missing' ? 'Install Claude Code'
                    : ClaudeSetup && claudeState === 'signed_out' ? 'Sign in'
                    : claudeState === 'error' ? 'Retry' : 'Check connection'}
                </Button>}
              </div>
            )}
          </div>
          {claudeAction && ClaudeSetup && <Surface bordered variant="settings" density="compact" className="mt-3 overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] px-3 py-2">
              <p role="status" className="text-xs text-[var(--color-text-secondary)]">
                {claudeSetupState === 'done' ? (claudeAction === 'install' ? 'Claude Code installed' : 'Signed in to Claude')
                  : claudeSetupState === 'checking' ? 'Checking connection…'
                  : claudeAction === 'install' ? 'Installing Claude Code' : 'Sign in to Claude'}
              </p>
              <div className="flex items-center gap-2">
                {claudeError && <Button size="small" type="button" variant="secondary" onClick={() => { setClaudeError(''); setClaudeSetupState('running'); setClaudeAttempt(value => value + 1) }}>Retry</Button>}
                <Button size="small" type="button" variant="secondary" disabled={claudeSetupState === 'checking'} onClick={() => { setClaudeAction(null); if (claudeSetupState !== 'done') void checkClaude() }}>{claudeSetupState === 'done' ? 'Done' : claudeSetupState === 'checking' ? 'Checking…' : claudeError ? 'Close' : 'Cancel'}</Button>
              </div>
            </div>
            <ClaudeSetup key={`${claudeAction}-${claudeAttempt}`} action={claudeAction} onExit={finishClaudeSetup} />
          </Surface>}
          {claudeError && <p role="alert" className="mt-2 text-xs text-[var(--color-status-danger)]">{claudeError}</p>}
        </ProviderFrame>
      )}

      {antigravityState !== 'unavailable' && (
        <ProviderFrame appearance={appearance}>
          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-ui-md font-medium text-[var(--color-text-primary)]">
                <ModelSourceIcon model="antigravity" provider="antigravity" />
                Antigravity
              </p>
              <p className="mt-1 mobile-secondary text-ui-sm leading-5 text-[var(--color-text-muted)]">
                {antigravityState === 'missing' ? `Install the Antigravity CLI (agy) in ${claudeEnvironment} to use it with Nubols.`
                  : antigravityState === 'signed_out' ? `Antigravity CLI is installed in ${claudeEnvironment}. Run agy acp --login (or /auth antigravity) to connect.`
                  : antigravityState === 'error' ? 'Could not check Antigravity. Retry or check your agy CLI installation.'
                  : `Use the Antigravity CLI (agy acp) in ${claudeEnvironment}.`}
              </p>
            </div>
            {antigravityState === 'checking' ? <ProviderActionSkeleton /> : (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {antigravityState === 'connected' && <ConnectedBadge />}
                <Button size="small" type="button" variant="secondary" onClick={() => { void checkAntigravity() }}>
                  {antigravityState === 'error' ? 'Retry' : 'Check connection'}
                </Button>
              </div>
            )}
          </div>
        </ProviderFrame>
      )}

      <ApiKeyProviderCard
        transport={transport}
        route="/auth/opencode"
        title="OpenCode Go"
        icon={<ModelSourceIcon model="opencode" provider="opencode" />}
        description={setError => (
          <>
            Connect with an API key from{' '}
            <a
              href="https://opencode.ai/auth"
              onClick={event => openExternalLink(event, setError)}
              target="_blank"
              rel="noreferrer"
              className="text-[var(--color-text-secondary)] underline decoration-[var(--color-border-subtle)] underline-offset-2 hover:text-[var(--color-text-primary)]"
            >
              opencode.ai/auth
            </a>
            .
          </>
        )}
        placeholder="oc-go-…"
        keyLabel="OpenCode Go API key"
        appearance={appearance}
        onChanged={onProviderConnected}
        onConnectedChange={setOpenCodeConnected}
      />

      <ApiKeyProviderCard
        transport={transport}
        route="/auth/openrouter"
        title="OpenRouter"
        icon={<ModelSourceIcon model="openrouter" provider="openrouter" />}
        description={setError => (
          <>
            One key for hundreds of models. Create one at{' '}
            <a
              href="https://openrouter.ai/settings/keys"
              onClick={event => openExternalLink(event, setError)}
              target="_blank"
              rel="noreferrer"
              className="text-[var(--color-text-secondary)] underline decoration-[var(--color-border-subtle)] underline-offset-2 hover:text-[var(--color-text-primary)]"
            >
              openrouter.ai/settings/keys
            </a>
            .
          </>
        )}
        placeholder="sk-or-…"
        keyLabel="OpenRouter API key"
        environmentVariable="NUBOLS_OPENROUTER_API_KEY"
        appearance={appearance}
        hideWhenUnsupported
        onChanged={onProviderConnected}
        onConnectedChange={setOpenRouterConnected}
      />

      <OllamaCard
        transport={transport}
        appearance={appearance}
        onAvailableChange={setOllamaConnected}
        onChanged={onProviderConnected}
      />

      {/* Web search and fetch, not a model provider. Hidden on runtimes without the route. */}
      <ApiKeyProviderCard
        transport={transport}
        route="/auth/firecrawl"
        title="Firecrawl"
        icon={<ModelSourceIcon model="firecrawl" provider="firecrawl" />}
        description={setError => (
          <>
            Web search and fetch. Works without a key at low limits; get a free key from{' '}
            <a
              href="https://firecrawl.dev"
              onClick={event => openExternalLink(event, setError)}
              target="_blank"
              rel="noreferrer"
              className="text-[var(--color-text-secondary)] underline decoration-[var(--color-border-subtle)] underline-offset-2 hover:text-[var(--color-text-primary)]"
            >
              firecrawl.dev
            </a>
            .
          </>
        )}
        placeholder="fc-…"
        keyLabel="Firecrawl API key"
        environmentVariable="NUBOLS_FIRECRAWL_API_KEY"
        appearance={appearance}
        hideWhenUnsupported
      />
    </div></TooltipProvider>
  )
}
