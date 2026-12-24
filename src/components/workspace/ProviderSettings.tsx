import { settingsFieldClassName } from '../ui/settings-field'
import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { ExternalLink, Eye, EyeOff, LogOut, Plus } from 'lucide-react'
import { Button } from '#nubols/components/ui/button'
import { Skeleton } from '#nubols/components/ui/skeleton'
import { Surface } from '#nubols/components/ui/surface'
import { ModelSourceIcon } from '#nubols/components/ui/model-icon'
import { ContextSelect } from '../ui/context-select'
import { fieldControlVariants } from '../ui/form-variants'
import { cn } from '#nubols/lib/utils'
import { useRemembered } from '#nubols/hooks/useRemembered'
import { recall } from '#nubols/lib/remembered'
import {
  isKnownAddedProviders, isKnownChatGptState, isKnownCliState, isKnownKeyState, isKnownOllamaStatus, savedKeyState,
  type AddedProvider, type AddedProviders, type ApiKeyStatus, type KnownChatGptState, type KnownCliState, type OllamaStatus, type ProviderType, type SavedKeyState,
} from '#nubols/lib/providerStatus'
import type { RuntimeTransport } from '#nubols/runtime/transport'
import { openExternalLink, openExternalUrl } from '#nubols/lib/externalLink'
import { getRuntimeHostServices, type ClaudeSetupProps as CliSetupProps, type RuntimeHostServices } from '#nubols/runtime/hostServices'
import { TooltipProvider } from '../ui/tooltip'

export interface ProviderSettingsProps {
  transport: RuntimeTransport
  environment?: 'local' | 'remote'
  providerHostServices?: Pick<RuntimeHostServices, 'claudeSetup' | 'antigravitySetup' | 'claudeEnvironmentLabel'>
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

type CliState = 'checking' | 'unavailable' | 'missing' | 'signed_out' | 'connected' | 'error'

async function readCliState(transport: RuntimeTransport, route: string, signal?: AbortSignal): Promise<CliState> {
  const response = await transport.request(`${route}?refresh=1`, { signal })
  if (response.status === 404) return 'unavailable'
  if (!response.ok) throw new Error('Could not check this provider')
  const { status } = await response.json() as { status?: string }
  return isKnownCliState(status) ? status : 'error'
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
function ReauthConfirm({ message, confirmLabel, keepLabel = 'Keep current', onKeep, onConfirm }: {
  message: string
  keepLabel?: string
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
          {keepLabel}
        </Button>
        <Button size="small" variant="secondary" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </div>
  )
}

/**
 * A provider used through its own command-line tool (Claude Code,
 * Antigravity). The text says what is missing and the button does it: Install,
 * Connect, or Check connection when this host cannot run the step itself.
 */
function CliProviderCard({ transport, route, title, icon, loginCommand, helpUrl, Setup, allowInstall = true, cliEnvironment, appearance, onChanged, onConnectedChange }: {
  transport: RuntimeTransport
  route: string
  title: string
  icon: ReactNode
  /** Shown when this host cannot run the sign-in itself. */
  loginCommand: string
  helpUrl: string
  /** Runs the tool's installer and sign-in where the runtime runs. */
  Setup?: ComponentType<CliSetupProps>
  allowInstall?: boolean
  cliEnvironment: string
  appearance: 'settings' | 'setup'
  onChanged?: () => void
  onConnectedChange: (connected: boolean) => void
}) {
  const [state, setState] = useRemembered<CliState, KnownCliState>(transport, route, 'checking', isKnownCliState, true)
  const statusCheck = useRef<AbortController | null>(null)
  const [action, setAction] = useState<'install' | 'login' | null>(null)
  const [setupState, setSetupState] = useState<'running' | 'checking' | 'done' | 'failed'>('running')
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    onConnectedChange(state === 'connected')
  }, [state, onConnectedChange])

  useEffect(() => {
    const controller = new AbortController()
    statusCheck.current = controller
    void readCliState(transport, route, controller.signal)
      .then(next => { if (!controller.signal.aborted) setState(next) })
      .catch(() => { if (!controller.signal.aborted) setState('error') })
    return () => controller.abort()
  }, [transport, route, setState])

  const check = useCallback(async () => {
    statusCheck.current?.abort()
    setError('')
    setState('checking')
    try {
      const next = await readCliState(transport, route, AbortSignal.timeout(15000))
      setState(next)
      if (next === 'connected') onChanged?.()
      return next
    } catch {
      setState('error')
      return 'error' as const
    }
  }, [transport, route, setState, onChanged])

  const start = (next: 'install' | 'login') => {
    statusCheck.current?.abort()
    setError('')
    setSetupState('running')
    setAction(next)
  }

  const finishSetup = useCallback(async (result: { code?: number | null; reason?: string | null; error?: string }) => {
    setSetupState('checking')
    const next = await check()
    const successful = next === 'connected' || (action === 'install' && next === 'signed_out')
    if (successful && !result.error && result.reason !== 'timed_out' && !result.code) { setSetupState('done'); return }
    setSetupState('failed')
    setError(result.reason === 'timed_out' ? `${title} setup timed out. You can retry.`
      : result.error ?? (result.code
        ? `${title} setup exited with code ${result.code}. Review the output below and retry.`
        : action === 'install' ? `Installation finished, but ${title} could not be detected. Review the output below.`
        : 'Sign-in did not complete. Review the output below and retry.'))
  }, [check, action, title])

  if (state === 'unavailable') return null
  const step = !Setup ? null : state === 'missing' && allowInstall ? 'install' as const : state === 'signed_out' ? 'login' as const : null
  return (
    <ProviderFrame appearance={appearance}>
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-ui-md font-medium text-[var(--color-text-primary)]">
            {icon}
            {title}
          </p>
          <p className="mt-1 mobile-secondary text-ui-sm leading-5 text-[var(--color-text-muted)]">
            {action && setupState === 'done' ? `${title} is ${action === 'install' ? 'installed' : 'connected'}.`
              : action && error ? 'Setup stopped. Review the output below or retry.'
              : action === 'install' ? `Installing ${title} with its official installer…`
              : action === 'login' ? `Complete the sign-in below. Your credentials stay with ${title}.`
              : state === 'missing' ? `Install ${title} in ${cliEnvironment} to use it with Nubols.`
              : state === 'signed_out' ? (step
                ? `${title} is already installed. Connect your account to use it with Nubols.`
                : <>{title} is already installed. Run <code>{loginCommand}</code> in {cliEnvironment}, then check the connection.</>)
              : state === 'error' ? `Could not check ${title}. Check the connection to try again.`
              : `Use your ${title} sign-in from ${cliEnvironment}.`}
            {' '}<a href={helpUrl} target="_blank" rel="noreferrer"
              onClick={event => openExternalLink(event, setError)} className="underline underline-offset-2">Help</a>
          </p>
        </div>
        {state === 'checking' && !action ? <ProviderActionSkeleton /> : (
          <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:[&>button]:flex-1">
            {state === 'connected' && <ConnectedBadge />}
            {!action && (
              <Button size="small" variant="secondary" onClick={() => { if (step) start(step); else void check() }}>
                {step === 'install' ? 'Install' : step === 'login' ? 'Connect' : 'Check connection'}
              </Button>
            )}
          </div>
        )}
      </div>
      {action && Setup && <Surface bordered variant="settings" density="compact" className="mt-3 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] px-3 py-2">
          <p role="status" className="text-xs text-[var(--color-text-secondary)]">
            {setupState === 'done' ? `${title} ${action === 'install' ? 'installed' : 'connected'}`
              : setupState === 'checking' ? 'Checking connection…'
              : action === 'install' ? `Installing ${title}` : `Connecting ${title}`}
          </p>
          <div className="flex items-center gap-2">
            {error && <Button size="small" variant="secondary" onClick={() => { start(action); setAttempt(value => value + 1) }}>Retry</Button>}
            <Button size="small" variant="secondary" disabled={setupState === 'checking'} onClick={() => { setAction(null); if (setupState !== 'done') void check() }}>
              {setupState === 'done' ? 'Done' : setupState === 'checking' ? 'Checking…' : error ? 'Close' : 'Cancel'}
            </Button>
          </div>
        </div>
        <Setup key={`${action}-${attempt}`} action={action} onExit={finishSetup} />
      </Surface>}
      {error && <p role="alert" className="mt-2 text-xs text-[var(--color-status-danger)]">{error}</p>}
    </ProviderFrame>
  )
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
  const [status, setStatus] = useRemembered<SavedKeyState | 'checking' | 'failed' | 'unsupported', SavedKeyState | 'unsupported'>(
    transport, route, 'checking', isKnownKeyState, true)
  const connected = typeof status === 'object' && status.connected
  const stored = typeof status === 'object' && status.stored
  const statusCheck = useRef<AbortController | null>(null)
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
    statusCheck.current = controller
    void read(controller.signal)
      .then(payload => {
        if (controller.signal.aborted) return
        setStatus(savedKeyState(payload))
      })
      .catch(reason => {
        if (controller.signal.aborted) return
        setError(reason instanceof Error ? reason.message : `${title} status failed`)
        if (!recall(transport, route, isKnownKeyState)) setStatus('failed')
      })
    return () => controller.abort()
  }, [read, title, transport, route, setStatus])

  const closeForm = () => {
    setEditing(false)
    setConfirming(false)
    setKey('')
  }

  const save = async () => {
    const apiKey = key.trim()
    if (!apiKey) return
    // Its answer would describe the key from before this change.
    statusCheck.current?.abort()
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
      setStatus({ connected: true, stored: true })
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
    statusCheck.current?.abort()
    setError('')
    try {
      const response = await transport.request(route, { method: 'DELETE' })
      if (!response.ok) throw new Error(`Could not disconnect ${title}`)
      // An environment key can remain active after the saved key is removed.
      const payload = await read()
      setStatus({ connected: Boolean(payload?.authenticated), stored: false })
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
          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap max-sm:[&>button]:flex-1">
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

/**
 * Ollama has no sign-in: the runtime reports whether its server answers and
 * how many models it serves. Hidden on runtimes without /auth/ollama.
 */
function OllamaCard({ transport, cliEnvironment, appearance, onAvailableChange, onChanged }: {
  transport: RuntimeTransport
  cliEnvironment: string
  appearance: 'settings' | 'setup'
  onAvailableChange?: (available: boolean) => void
  onChanged?: () => void
}) {
  const [status, setStatus] = useRemembered<OllamaStatus | 'checking' | 'unsupported' | 'failed', OllamaStatus | 'unsupported'>(
    transport, '/auth/ollama', 'checking', isKnownOllamaStatus, true)
  const statusCheck = useRef<AbortController | null>(null)

  const check = useCallback(async (signal?: AbortSignal) => {
    const response = await transport.request('/auth/ollama', { signal })
    if (response.status === 404) return 'unsupported' as const
    if (!response.ok) throw new Error('Could not check Ollama')
    return await response.json() as OllamaStatus
  }, [transport])

  useEffect(() => {
    const controller = new AbortController()
    statusCheck.current = controller
    void check(controller.signal)
      .then(next => { if (!controller.signal.aborted) setStatus(next) })
      .catch(() => { if (!controller.signal.aborted) setStatus('failed') })
    return () => controller.abort()
  }, [check, setStatus])

  const available = typeof status === 'object' && Boolean(status.available)
  useEffect(() => {
    onAvailableChange?.(available)
  }, [available, onAvailableChange])

  if (status === 'unsupported') return null
  const recheck = async () => {
    statusCheck.current?.abort()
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
              ? 'Could not check Ollama. Check the connection to try again.'
              : <>Run local models for free. Start it with <code>ollama serve</code> in {cliEnvironment}.</>)}
          </p>
        </div>
        {status === 'checking' ? <ProviderActionSkeleton /> : (
          <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:[&>button]:flex-1">
            {available && <ConnectedBadge />}
            <Button size="small" variant="secondary" onClick={() => { void recheck() }}>
              Check connection
            </Button>
          </div>
        )}
      </div>
    </ProviderFrame>
  )
}

type ProviderValues = Record<string, string>

const providerValues = (provider: AddedProvider | undefined, type: ProviderType): ProviderValues => {
  const values: ProviderValues = { name: provider?.name ?? '' }
  for (const field of type.fields) {
    const value = provider?.[field.id]
    values[field.id] = Array.isArray(value) ? value.join(', ') : value === undefined || value === null ? '' : String(value)
    if (field.kind === 'choice' && !values[field.id]) values[field.id] = field.options?.[0]?.value ?? ''
  }
  return values
}

/** A key sent to another computer over plain http can be read on the way. */
function sendsKeyUnencrypted(address: string, key: string): boolean {
  if (!key || /^https:/i.test(address)) return false
  const host = address.replace(/^http:\/\//i, '').split(/[/:]/)[0].toLowerCase()
  return host !== '' && host !== 'localhost' && !host.startsWith('127.') && !address.includes('[::1]')
}

/** The fields of a provider, new or saved. The runtime says which ones each type has. */
function ProviderForm({ transport, types, provider, environment, onCancel, onSaved }: {
  transport: RuntimeTransport
  types: ProviderType[]
  provider?: AddedProvider
  environment: 'local' | 'remote'
  onCancel: () => void
  onSaved: (provider: AddedProvider) => void
}) {
  const [type, setType] = useState(() => types.find(item => item.id === provider?.type) ?? types[0])
  const [values, setValues] = useState(() => providerValues(provider, type))
  const [busy, setBusy] = useState<'test' | 'save' | null>(null)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  const fields = type.fields.filter(field => Object.entries(field.when ?? {}).every(([key, value]) => values[key] === value))
  const change = (id: string, value: string) => { setResult(null); setValues(current => ({ ...current, [id]: value })) }
  const complete = fields.every(field => !field.required || values[field.id]?.trim() || (field.kind === 'key' && provider?.has_key))

  const send = async (action: 'test' | 'save') => {
    const body: Record<string, string> = provider ? { id: provider.id } : { type: type.id }
    // Only what is on screen; an empty key keeps the saved one.
    for (const [id, value] of Object.entries(values)) {
      const field = type.fields.find(item => item.id === id)
      if (id !== 'name' && !fields.includes(field!)) continue
      if (field?.kind === 'key' && !value.trim()) continue
      if (id === 'name' && !value.trim()) continue
      body[id] = value
    }
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(action)
    setResult(null)
    try {
      const response = await transport.request(action === 'test' ? '/providers/test' : provider ? `/providers/${provider.id}` : '/providers', {
        method: action === 'save' && provider ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      const payload = await response.json().catch(() => null) as { ok?: boolean; error?: string; model?: string; models?: string[]; milliseconds?: number } | null
      if (controller.signal.aborted) return
      if (!response.ok || !payload) throw new Error(payload?.error || `The runtime answered ${response.status}.`)
      if (action === 'save') { onSaved(payload as unknown as AddedProvider); return }
      const count = payload.models?.length ?? 0
      setResult(payload.ok
        ? { ok: true, text: `${payload.model} answered in ${((payload.milliseconds ?? 0) / 1000).toFixed(1)} s. ${count} ${count === 1 ? 'model' : 'models'} available.` }
        : { ok: false, text: payload.error ?? 'The test failed.' })
    } catch (reason) {
      if (controller.signal.aborted) return
      setResult({ ok: false, text: reason instanceof Error ? reason.message : 'Could not reach the runtime.' })
    } finally {
      if (!controller.signal.aborted) setBusy(null)
    }
  }

  const label = 'mb-1 block text-ui-xs text-[var(--color-text-muted)]'
  return (
    <form
      className="mt-3 border-t border-[var(--color-border-subtle)] pt-3"
      onSubmit={event => { event.preventDefault(); if (complete && !busy) void send('save') }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {!provider && (
          <div className="min-w-0">
            <span className={label}>Type</span>
            <ContextSelect ariaLabel="Provider type" side="bottom" contentWidth="w-64" value={type.id}
              options={types.map(item => ({ value: item.id, label: item.title, icon: <ModelSourceIcon model="" provider={item.id} /> }))}
              onChange={id => {
                const next = types.find(item => item.id === id)!
                setType(next)
                setValues(current => ({ ...providerValues(undefined, next), name: current.name }))
                setResult(null)
              }} />
          </div>
        )}
        <label className={cn('min-w-0', provider && 'sm:col-span-2')}>
          <span className={label}>Name</span>
          <input value={values.name} onChange={event => change('name', event.target.value)} placeholder={type.title}
            maxLength={60} spellCheck={false} autoComplete="off" className={fieldControlVariants({ size: 'default' })} />
        </label>
        {fields.map(field => field.kind === 'choice' ? (
          <div key={field.id} className="min-w-0">
            <span className={label}>{field.label}</span>
            <ContextSelect ariaLabel={field.label} side="bottom" contentWidth="w-60" value={values[field.id]}
              options={field.options ?? []} onChange={value => change(field.id, value)} />
          </div>
        ) : (
          <label key={field.id} className="min-w-0">
            <span className={label}>{field.label}{!field.required && ' (optional)'}</span>
            <input
              type={field.kind === 'key' ? 'password' : 'text'}
              inputMode={field.kind === 'number' ? 'numeric' : undefined}
              value={values[field.id]}
              onChange={event => change(field.id, event.target.value)}
              placeholder={field.kind === 'key' && provider?.has_key ? 'Saved. Leave empty to keep it.' : field.placeholder}
              spellCheck={false}
              autoComplete="off"
              className={fieldControlVariants({ size: 'default' })}
            />
          </label>
        ))}
      </div>
      {type.id === 'custom' && environment === 'remote' && (
        <p className="mt-2 text-ui-xs leading-5 text-[var(--color-text-muted)]">
          Nubols runs on another computer here, so localhost is that computer, not yours.
        </p>
      )}
      {type.id === 'custom' && sendsKeyUnencrypted(values.url ?? '', values.api_key || (provider?.has_key ? 'saved' : '')) && (
        <p className="mt-2 text-ui-xs leading-5 text-[var(--color-status-warning)]">
          This address is not encrypted: others on the network could read the key. Use https if the server has it.
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2 max-sm:[&>button]:flex-1">
        <p role="status" className={cn('min-w-0 flex-1 basis-48 break-words text-ui-xs leading-5 max-sm:basis-full',
          result && (result.ok ? 'text-[var(--color-status-success)]' : 'text-[var(--color-status-danger)]'))}>
          {result?.text}
        </p>
        <Button size="small" type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button size="small" type="button" variant="secondary" disabled={!complete || busy !== null} onClick={() => { void send('test') }}>
          {busy === 'test' ? 'Testing…' : 'Test'}
        </Button>
        <Button size="small" type="submit" variant="secondary" disabled={!complete || busy !== null}>
          {busy === 'save' ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  )
}

/**
 * Providers the user added (a local server, Azure OpenAI, Vertex AI, Bedrock,
 * an OpenAI or Anthropic key), then the row that adds one. Hidden on runtimes
 * without /providers.
 */
function AddedProviderRows({ transport, environment, appearance, onChanged, onConnectedChange }: {
  transport: RuntimeTransport
  environment: 'local' | 'remote'
  appearance: 'settings' | 'setup'
  onChanged?: () => void
  onConnectedChange: (ids: string[]) => void
}) {
  const [known, setKnown] = useRemembered<AddedProviders | null, AddedProviders>(transport, '/providers', null, isKnownAddedProviders, true)
  // The provider whose form is open ('' for a new one), or being removed.
  const [editing, setEditing] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await transport.request('/providers', { signal })
    if (!response.ok) return
    const payload: unknown = await response.json()
    if (!signal?.aborted && isKnownAddedProviders(payload)) setKnown(payload)
  }, [transport, setKnown])
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal).catch(() => { /* the last known list stays */ })
    return () => controller.abort()
  }, [load])

  const ids = known?.providers.map(provider => provider.id).join('\n') ?? ''
  useEffect(() => { onConnectedChange(ids ? ids.split('\n') : []) }, [ids, onConnectedChange])

  if (!known || known.types.length === 0) return null
  const saved = (provider: AddedProvider) => {
    const exists = known.providers.some(item => item.id === provider.id)
    setKnown({ ...known, providers: exists ? known.providers.map(item => item.id === provider.id ? provider : item) : [...known.providers, provider] })
    setEditing(null)
    onChanged?.()
  }
  const remove = async (provider: AddedProvider) => {
    setRemoving(null)
    setError('')
    try {
      const response = await transport.request(`/providers/${provider.id}`, { method: 'DELETE' })
      if (!response.ok && response.status !== 404) throw new Error(`Could not remove ${provider.name}.`)
      setKnown({ ...known, providers: known.providers.filter(item => item.id !== provider.id) })
      onChanged?.()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Could not remove ${provider.name}.`)
    }
  }
  const row = 'flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4'
  const title = 'flex min-w-0 items-center gap-2 text-ui-md font-medium text-[var(--color-text-primary)]'
  const detail = 'mt-1 mobile-secondary break-words text-ui-sm leading-5 text-[var(--color-text-muted)]'
  return <>
    {known.providers.map(provider => (
      <ProviderFrame key={provider.id} appearance={appearance}>
        <div className={row}>
          <div className="min-w-0 flex-1">
            <p className={title}>
              <ModelSourceIcon model="" provider={provider.type} />
              <span className="min-w-0 break-words">{provider.name}</span>
            </p>
            <p className={detail}>
              {known.types.find(type => type.id === provider.type)?.title ?? provider.type}
              {provider.type === 'custom' ? ` at ${provider.base_url}` : ''}
            </p>
          </div>
          {editing !== provider.id && (
            <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:[&>button]:flex-1">
              <Button size="small" variant="secondary" onClick={() => { setRemoving(null); setEditing(provider.id) }}>Edit</Button>
              <Button size="small" variant="secondary" onClick={() => { setEditing(null); setRemoving(provider.id) }}>Remove</Button>
            </div>
          )}
        </div>
        {removing === provider.id && (
          <ReauthConfirm message={`Remove ${provider.name} and its key? Chats that use it will need another model.`} confirmLabel="Remove"
            keepLabel="Keep" onKeep={() => setRemoving(null)} onConfirm={() => { void remove(provider) }} />
        )}
        {editing === provider.id && (
          <ProviderForm transport={transport} types={known.types} provider={provider} environment={environment}
            onCancel={() => setEditing(null)} onSaved={saved} />
        )}
      </ProviderFrame>
    ))}
    <ProviderFrame appearance={appearance}>
      <div className={row}>
        <div className="min-w-0 flex-1">
          <p className={title}><Plus size={16} aria-hidden="true" />Add provider</p>
          <p className={detail}>A local or custom server, Azure OpenAI, Vertex AI, Amazon Bedrock, or an OpenAI or Anthropic API key.</p>
        </div>
        {editing !== '' && (
          <Button size="small" variant="secondary" className="shrink-0" onClick={() => { setRemoving(null); setEditing('') }}>Add</Button>
        )}
      </div>
      {editing === '' && (
        <ProviderForm transport={transport} types={known.types} environment={environment} onCancel={() => setEditing(null)} onSaved={saved} />
      )}
      {error && <p role="alert" className="mt-2 text-ui-2xs leading-4 text-[var(--color-status-danger)]">{error}</p>}
    </ProviderFrame>
  </>
}

/**
 * Organization-neutral provider connection panel. Talks to the runtime through
 * the neutral /auth/chatgpt, /auth/claude, /auth/opencode, /auth/openrouter, /auth/ollama,
 * /auth/firecrawl and /providers endpoints, which a local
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
  const [chatGptState, setChatGptState] = useRemembered<ChatGptState, KnownChatGptState>(
    transport, '/auth/chatgpt', 'checking', isKnownChatGptState, true)
  // A remembered state can be acted on while its check still runs; the action
  // stops that check, whose answer would be out of date.
  const chatGptCheck = useRef<AbortController | null>(null)
  const [chatGptError, setChatGptError] = useState('')
  const [chatGptFlow, setChatGptFlow] = useState<ChatGptFlow | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    chatGptCheck.current = controller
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
  }, [transport, setChatGptState])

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
  }, [chatGptFlow, onProviderConnected, transport, setChatGptState])

  const disconnectChatGpt = useCallback(async () => {
    chatGptCheck.current?.abort()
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
  }, [transport, onProviderConnected, setChatGptState])

  const startChatGptLogin = useCallback(async () => {
    chatGptCheck.current?.abort()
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
  }, [transport, environment, setChatGptState])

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
  }, [chatGptFlow, transport, setChatGptState])

  const [claudeConnected, setClaudeConnected] = useState(false)
  const [antigravityConnected, setAntigravityConnected] = useState(false)
  const cliEnvironment = providerHostServices?.claudeEnvironmentLabel ?? getRuntimeHostServices().claudeEnvironmentLabel ?? 'the environment where Nubols runs'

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

  // API-key providers report their own state; only model providers feed onConnectionsChange.
  const [opencodeConnected, setOpenCodeConnected] = useState(false)
  const [openrouterConnected, setOpenRouterConnected] = useState(false)
  const [ollamaConnected, setOllamaConnected] = useState(false)
  const [addedConnected, setAddedConnected] = useState<string[]>([])

  useEffect(() => {
    onConnectionsChange?.([
      ...(chatGptState === 'connected' ? ['openai-chatgpt'] : []),
      ...(claudeConnected ? ['claude-agent'] : []),
      ...(antigravityConnected ? ['antigravity'] : []),
      ...(opencodeConnected ? ['opencode-go'] : []),
      ...(openrouterConnected ? ['openrouter'] : []),
      ...(ollamaConnected ? ['ollama'] : []),
      ...addedConnected,
    ])
  }, [chatGptState, claudeConnected, antigravityConnected, opencodeConnected, openrouterConnected, ollamaConnected, addedConnected, onConnectionsChange])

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
            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap max-sm:[&>button]:flex-1">
              <ConnectedBadge />
              <Button size="small" variant="secondary" onClick={() => { void disconnectChatGpt() }}>
                <LogOut size={13} />
                Disconnect
              </Button>
            </div>
          ) : chatGptState !== 'pending' && chatGptState !== 'unavailable' ? (
            <Button
              size="small"
              variant="secondary"
              disabled={chatGptState === 'starting'}
              onClick={() => { void startChatGptLogin() }}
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

      <CliProviderCard
        transport={transport}
        route="/auth/claude"
        title="Claude Code"
        icon={<ModelSourceIcon model="claude" provider="claude-agent" />}
        loginCommand="claude auth login"
        helpUrl="https://code.claude.com/docs/en/setup"
        Setup={providerHostServices?.claudeSetup ?? getRuntimeHostServices().claudeSetup}
        allowInstall={environment === 'local'}
        cliEnvironment={cliEnvironment}
        appearance={appearance}
        onChanged={onProviderConnected}
        onConnectedChange={setClaudeConnected}
      />

      <CliProviderCard
        transport={transport}
        route="/auth/antigravity"
        title="Antigravity"
        icon={<ModelSourceIcon model="antigravity" provider="antigravity" />}
        loginCommand="agy acp --login"
        helpUrl="https://antigravity.google/docs/getting-started"
        Setup={providerHostServices?.antigravitySetup ?? getRuntimeHostServices().antigravitySetup}
        allowInstall={false}
        cliEnvironment={cliEnvironment}
        appearance={appearance}
        onChanged={onProviderConnected}
        onConnectedChange={setAntigravityConnected}
      />

      <ApiKeyProviderCard
        transport={transport}
        route="/auth/opencode"
        title="OpenCode Go"
        icon={<ModelSourceIcon model="opencode" provider="opencode" />}
        description={setError => (
          <>
            Use OpenCode Go models with an API key from{' '}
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
            Use hundreds of models with one API key from{' '}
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
        cliEnvironment={cliEnvironment}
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
            Search and read the web. Raise its limits with a free API key from{' '}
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

      <AddedProviderRows
        transport={transport}
        environment={environment}
        appearance={appearance}
        onChanged={onProviderConnected}
        onConnectedChange={setAddedConnected}
      />
    </div></TooltipProvider>
  )
}
