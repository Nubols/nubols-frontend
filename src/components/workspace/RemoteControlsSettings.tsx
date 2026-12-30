import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, CircleAlert, Smartphone, Trash2 } from 'lucide-react'
import { Button, IconButton } from '#nubols/components/ui/button'
import { ContextSelect } from '#nubols/components/ui/context-select'
import { MultiSelect } from '#nubols/components/ui/multi-select'
import { ConfirmPopover } from '#nubols/components/ui/confirm-popover'
import { SettingsRow, SettingsSection } from '#nubols/components/ui/settings-layout'
import { FormMessage, Input } from '../ui/form'
import { Switch } from '#nubols/components/ui/switch'
import { openExternalUrl } from '#nubols/lib/externalLink'
import { fetchChats, type ChatSession } from '#nubols/lib/api'
import type { RuntimeTransport } from '#nubols/runtime/transport'
import { answerPhone, changePhone, createPhoneCode, fetchPhoneAccess, lastPhoneAccess, removePhone, runsAnything, setPhoneAccess, setPhoneAccount, sharedHost, type Phone, type PhoneAccount, type PhoneLevel } from '#nubols/lib/phoneAccess'
import { qrCode } from '#nubols/lib/qrCode'

const POLL_MS = 1500

function lastUsed(seconds: number): string {
  const minutes = Math.floor((Date.now() / 1000 - seconds) / 60)
  if (minutes < 5) return 'Used just now'
  if (minutes < 60) return `Used ${minutes} minutes ago`
  return `Last used ${new Date(seconds * 1000).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
}

/** Always dark on white, whatever the theme: cameras expect it. */
function QrCode({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const rows = qrCode(text)
    return { size: rows.length + 8, path: rows.flatMap((row, y) => row.map((dark, x) => dark ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('') }
  }, [text])
  return (
    <svg role="img" aria-label="QR code to add a remote control" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges"
      className="size-52 shrink-0 rounded-[var(--radius-control)] bg-white">
      <path d={path} fill="#000" />
    </svg>
  )
}

const LEVELS: { value: PhoneLevel; label: string; description: string }[] = [
  { value: 'view', label: 'View only', description: 'Reads sessions. It cannot send messages.' },
  { value: 'ask', label: 'Ask first', description: 'Sends messages. Commands and file changes wait for your approval on this machine.' },
  { value: 'full', label: 'Full access', description: 'Approves and runs anything, and changes settings, as you do here. Only for a device you keep locked.' },
]

const TERMINAL = [
  { value: 'off', label: 'Off', description: 'It cannot open a terminal on this machine.' },
  { value: 'on', label: 'Allowed', description: 'Opens a terminal on this machine and runs commands in it, and changes settings. Nothing asks first, whatever its access and sessions are.' },
] as const

type Change = Partial<Pick<Phone, 'name' | 'level' | 'sessions' | 'terminal'>>

/** An accepted remote control: its name and last use, and its settings once opened. */
function Device({ phone, on, sessions, onChange, onRemove }: {
  phone: Phone
  on: boolean
  sessions: ChatSession[]
  onChange: (change: Change) => void
  onRemove: () => void
}) {
  const [open, setOpen] = useState(false)
  const Chevron = open ? ChevronDown : ChevronRight
  return <div>
    <div className="flex items-center gap-2 py-3.5">
      <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}
        className="min-w-0 flex-1 cursor-pointer rounded-[var(--radius-control)] text-left focus-visible:outline-2 focus-visible:outline-[var(--color-status-info)]">
        <span className="flex items-center gap-2 text-ui-md text-[var(--color-text-primary)]">
          <Smartphone size={15} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 truncate">{phone.name}</span>
          {runsAnything(phone) && <CircleAlert size={15} role="img" aria-label="Can run any command" className="shrink-0 text-[var(--color-status-danger-strong)]" />}
          <Chevron size={14} aria-hidden="true" className="shrink-0 text-[var(--color-text-muted)]" />
        </span>
        <span className="mt-0.5 block mobile-secondary text-ui-sm leading-5 text-[var(--color-text-muted)]">
          {on ? `${lastUsed(phone.seen)} · ${LEVELS.find(level => level.value === phone.level)?.label}${phone.terminal ? ' · Terminal' : ''}` : 'Cannot connect while this is off'}
        </span>
      </button>
      <ConfirmPopover title={`Remove ${phone.name}?`} description="It loses access at once. To use it again, add it again."
        confirmLabel="Remove" onConfirm={onRemove}
        trigger={<IconButton label={`Remove ${phone.name}`} variant="ghost"><Trash2 size={15} /></IconButton>} />
    </div>
    {open && <div className="divide-y divide-[var(--color-border-subtle)] border-t border-[var(--color-border-subtle)] pl-6">
      <DeviceRows phone={phone} sessions={sessions} onChange={onChange} />
    </div>}
  </div>
}

function DeviceRows({ phone, sessions, onChange }: { phone: Phone; sessions: ChatSession[]; onChange: (change: Change) => void }) {
  return <>
    <SettingsRow label="Name">
      <Input key={phone.name} aria-label={`Name of ${phone.name}`} defaultValue={phone.name} maxLength={60} spellCheck={false} className="sm:w-52"
        onBlur={event => { const name = event.target.value.trim(); if (!name) event.target.value = phone.name; else if (name !== phone.name) onChange({ name }) }}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
    </SettingsRow>
    <SettingsRow label="Access" description={LEVELS.find(level => level.value === phone.level)?.description}>
      <ContextSelect ariaLabel={`Access of ${phone.name}`} appearance="row" side="bottom" value={phone.level} options={LEVELS} onChange={level => onChange({ level })} />
    </SettingsRow>
    <SettingsRow label="Sessions" description={phone.sessions ? 'It sees only the sessions you choose, and cannot start new ones.' : 'It sees every session, and can start new ones.'}>
      <ContextSelect ariaLabel={`Sessions of ${phone.name}`} appearance="row" side="bottom" value={phone.sessions ? 'chosen' : 'all'}
        options={[{ value: 'all', label: 'All sessions' }, { value: 'chosen', label: 'Chosen sessions' }]}
        onChange={value => onChange({ sessions: value === 'all' ? null : [] })} />
    </SettingsRow>
    {phone.sessions && (
      <SettingsRow label="Chosen sessions">
        <MultiSelect appearance="row" value={phone.sessions} onChange={chosen => onChange({ sessions: chosen })} placeholder="None chosen" empty="No sessions yet."
          options={sessions.map(session => ({ value: session.name, label: session.display_name || session.name }))} />
      </SettingsRow>
    )}
    {phone.terminal !== undefined && (
      <SettingsRow label="Terminal" description={TERMINAL[phone.terminal ? 1 : 0].description}>
        <ContextSelect ariaLabel={`Terminal of ${phone.name}`} appearance="row" side="bottom" value={phone.terminal ? 'on' : 'off'} options={[...TERMINAL]} onChange={value => onChange({ terminal: value === 'on' })} />
      </SettingsRow>
    )}
    {runsAnything(phone) && (
      <div className="py-3.5">
        <p role="note" className="flex items-start gap-2.5 rounded-[var(--radius-control)] bg-[var(--color-status-danger-surface)] px-3.5 py-3 mobile-secondary text-ui-sm leading-5 text-[var(--color-status-danger-strong)]">
          <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>Anyone in your Tailscale network who gets into your account on {phone.name} could run any command on this machine.</span>
        </p>
      </div>
    )}
  </>
}

/** Settings, Remote controls: the user's other devices that control Nubols on this machine. */
export function RemoteControlsSettings({ account, transport }: { account?: PhoneAccount; /** This computer's runtime. */ transport: RuntimeTransport }) {
  const [access, setAccess] = useState(() => lastPhoneAccess(transport))
  // The account only follows an answer from now, not the last one known.
  const [asked, setAsked] = useState(false)
  const [pairing, setPairing] = useState<{ link: string } | null>(null)
  const [sessions, setSessions] = useState<ChatSession[]>([])
  // What the account lists: null for nothing, undefined while not known.
  const [shared, setShared] = useState<string | null>()
  // Just accepted: the owner chooses what it can do before anything else.
  const [accepted, setAccepted] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const run = async (work: () => Promise<void>) => {
    setError('')
    try { await work() } catch (reason) { setError(reason instanceof Error ? reason.message : 'Something went wrong.') }
  }

  useEffect(() => {
    let current = true
    fetchPhoneAccess(transport).then(next => {
      if (!current) return
      if (sharedHost(next) === null) setShared(null)
      setAccess(next)
      setAsked(true)
    })
      .catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'Could not load this page.') })
    return () => { current = false }
  }, [transport])

  const choosing = Boolean(access?.phones.some(phone => phone.sessions))
  useEffect(() => {
    if (!choosing) return
    const stop = new AbortController()
    fetchChats(transport, stop.signal).then(all => setSessions(all.filter(session => session.kind !== 'subagent'))).catch(() => { /* the names stay hidden */ })
    return () => stop.abort()
  }, [choosing, transport])

  // Only while something is about to change: the address, or a phone pairing.
  const waiting = Boolean(access?.on && (!access.ready || pairing || access.request || access.account))
  useEffect(() => {
    if (!waiting) return
    let current = true
    const timer = setInterval(() => {
      fetchPhoneAccess(transport).then(next => {
        if (!current) return
        setAccess(next)
        if (!next.ready) setPairing(null)
        else if (next.request) setPairing(null)
      }).catch(() => { /* the next try may work */ })
    }, POLL_MS)
    return () => { current = false; clearInterval(timer) }
  }, [waiting, transport])

  // The account follows what is true here, also when the address comes up later.
  const host = access && asked ? sharedHost(access) : undefined
  const name = access?.name ?? ''
  const signedIn = Boolean(account?.signedIn)
  const share = account?.share
  // One switch: while it is on, the account lists this computer. Signing in later, or an earlier version's choice, follows.
  const unlisted = Boolean(asked && access?.on && access.account === false && signedIn)
  useEffect(() => {
    if (!unlisted) return
    let current = true
    setPhoneAccount(true, transport).then(next => { if (current) setAccess(next) }).catch(() => { /* asked again when this opens */ })
    return () => { current = false }
  }, [unlisted, transport])
  useEffect(() => {
    if (!share || !signedIn || host === undefined || host === shared) return
    let current = true
    share(host, name).then(() => { if (current) setShared(host) })
      .catch(reason => { if (current) setError(`Could not update your Cloud account: ${reason instanceof Error ? reason.message : String(reason)}`) })
    return () => { current = false }
  }, [share, signedIn, host, name, shared])

  const connect = () => run(async () => {
    const code = await createPhoneCode(transport)
    setCopied(false)
    setPairing({ link: code.link })
  })
  const answer = (number: string, accept: boolean) => run(async () => {
    try {
      const before = new Set(access?.phones.map(phone => phone.id))
      const next = await answerPhone(number, accept, transport)
      setAccess(next)
      if (accept) setAccepted(next.phones.find(phone => !before.has(phone.id))?.id ?? null)
    } catch (reason) {
      setAccess(await fetchPhoneAccess(transport))
      throw reason
    }
  })
  // A code lasts minutes: take an old one off the screen instead of letting it fail.
  useEffect(() => {
    if (!pairing) return
    const timer = setTimeout(() => setPairing(null), 5 * 60_000 - 5000)
    return () => clearTimeout(timer)
  }, [pairing])

  const change = (phone: Phone) => (value: Change) => void run(async () => setAccess(await changePhone(phone.id, value, transport)))
  const choosingFor = access?.phones.find(phone => phone.id === accepted)
  if (choosingFor) return (
    <div className="space-y-5">
      <SettingsSection title={`${choosingFor.name} can control this machine`} description="Choose what it can do. You can change this here at any time.">
        <DeviceRows phone={choosingFor} sessions={sessions} onChange={change(choosingFor)} />
      </SettingsSection>
      {error && <FormMessage tone="danger" role="alert">{error}</FormMessage>}
      <div className="flex justify-end"><Button variant="primary" size="small" onClick={() => setAccepted(null)}>Done</Button></div>
    </div>
  )

  return (
    <div className="space-y-8">
      <SettingsSection>
        <SettingsRow label="Allow remote control"
          description={<>
            Use Nubols on this machine from your phone or another computer. They connect straight to it through Tailscale, a free private network, and you accept each one here. This machine has to stay awake.
            {signedIn && <> Your Nubols Cloud account lists its name and address, never your chats.</>}
          </>}>
          {/* Not drawn off and then flipped: only once it is known. */}
          {access && <Switch aria-label="Allow remote control" checked={access.on}
            onCheckedChange={on => {
              setPairing(null)
              setAccess(value => value && { ...value, on, ready: false, problem: null })
              void run(async () => {
                try {
                  setAccess(await setPhoneAccess(on, signedIn, transport))
                } catch (reason) {
                  setAccess(await fetchPhoneAccess(transport)) // what is true, not what was asked
                  throw reason
                }
              })
            }} />}
        </SettingsRow>

        {access?.on && !access.ready && (
          <SettingsRow label={access.problem ? 'One more step' : 'Connecting to Tailscale…'} description={access.problem?.message}>
            {access.problem?.url && (
              <Button variant="secondary" size="small" onClick={() => void run(() => openExternalUrl(access.problem!.url))}>
                {access.problem.code === 'not_installed' ? 'Get Tailscale' : 'Open the page'}
              </Button>
            )}
          </SettingsRow>
        )}

        {access?.request && (
          <SettingsRow label={<><Smartphone size={15} aria-hidden="true" />{access.request.name} wants to control this machine</>}
            description={<>Accept it only if that device shows <strong className="font-semibold tabular-nums text-[var(--color-text-primary)]">{access.request.number}</strong>.</>}>
            <Button variant="ghost" size="small" onClick={() => void answer(access.request!.number, false)}>Refuse</Button>
            <Button variant="primary" size="small" onClick={() => void answer(access.request!.number, true)}>Accept</Button>
          </SettingsRow>
        )}

        {access?.ready && !pairing && !access.request && (
          <SettingsRow label="Add a remote control" description={signedIn ? 'A device logged into your Nubols Cloud account finds this machine by itself. For any other, show a code to scan or copy.' : 'Shows a code to scan or copy. It works once, for five minutes.'}>
            <Button variant="secondary" size="small" onClick={() => void connect()}>Show code</Button>
          </SettingsRow>
        )}

        {access?.ready && pairing && (
          <div className="flex flex-col gap-5 py-3.5 sm:flex-row sm:items-center">
            <QrCode text={pairing.link} />
            <div className="min-w-0 space-y-3 text-ui-sm leading-5 text-[var(--color-text-muted)]">
              <ol className="list-decimal space-y-1.5 pl-4">
                <li>On your phone, install Tailscale and sign in with the same account as on this machine.</li>
                <li>Open <strong className="font-medium text-[var(--color-text-primary)]">nubols.com/app</strong> and add it to your home screen.</li>
                <li>Open it from there, choose <strong className="font-medium text-[var(--color-text-primary)]">My computer</strong> and scan this code. On a computer, copy it and paste it there.</li>
                <li>Check that both screens show the same number, and accept it here.</li>
              </ol>
              <div className="flex gap-2">
                <Button variant="secondary" size="small" onClick={() => void run(async () => { await navigator.clipboard.writeText(pairing.link.replace(/^.*#pair=/, '')); setCopied(true) })}>
                  {copied ? 'Copied' : 'Copy code'}
                </Button>
                <Button variant="ghost" size="small" onClick={() => setPairing(null)}>Cancel</Button>
              </div>
            </div>
          </div>
        )}
      </SettingsSection>

      {access && access.phones.length > 0 && (
        <SettingsSection title="Allowed" description="One you do not use for 10 days is removed.">
          {access.phones.map(phone => (
            <Device key={phone.id} phone={phone} on={access.on} sessions={sessions} onChange={change(phone)}
              onRemove={() => void run(async () => setAccess(await removePhone(phone.id, transport)))} />
          ))}
        </SettingsSection>
      )}
      {error && <FormMessage tone="danger" role="alert">{error}</FormMessage>}
    </div>
  )
}
