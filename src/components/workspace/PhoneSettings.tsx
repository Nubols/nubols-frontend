import { useEffect, useMemo, useState } from 'react'
import { Smartphone, Trash2 } from 'lucide-react'
import { Button, IconButton } from '#nubols/components/ui/button'
import { ContextSelect } from '#nubols/components/ui/context-select'
import { MultiSelect } from '#nubols/components/ui/multi-select'
import { ConfirmPopover } from '#nubols/components/ui/confirm-popover'
import { SettingsRow, SettingsSection } from '#nubols/components/ui/settings-layout'
import { settingsFieldClassName } from '../ui/settings-field'
import { Switch } from '#nubols/components/ui/switch'
import { openExternalUrl } from '#nubols/lib/externalLink'
import { fetchChats, type ChatSession } from '#nubols/lib/api'
import { answerPhone, changePhone, createPhoneCode, fetchPhoneAccess, removePhone, setPhoneAccess, setPhoneAccount, sharedHost, type Phone, type PhoneAccess, type PhoneAccount, type PhoneLevel } from '#nubols/lib/phoneAccess'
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
    <svg role="img" aria-label="QR code to connect a phone" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges"
      className="size-52 shrink-0 rounded-[var(--radius-control)] bg-white">
      <path d={path} fill="#000" />
    </svg>
  )
}

const LEVELS: { value: PhoneLevel; label: string; description: string }[] = [
  { value: 'view', label: 'View only', description: 'Reads sessions. It cannot send messages.' },
  { value: 'ask', label: 'Ask first', description: 'Sends messages. Commands and file changes wait for your approval on this computer.' },
  { value: 'full', label: 'Full access', description: 'Approves and runs anything, as you do here. Only for a phone you keep locked.' },
]

function PhoneRows({ phone, on, sessions, onChange, onRemove }: {
  phone: Phone
  on: boolean
  sessions: ChatSession[]
  onChange: (change: Partial<Pick<Phone, 'name' | 'level' | 'sessions'>>) => void
  onRemove: () => void
}) {
  return <>
    <SettingsRow label={<><Smartphone size={15} aria-hidden="true" />{phone.name}</>} description={on ? lastUsed(phone.seen) : 'Cannot connect while this is off'}>
      <ConfirmPopover title={`Remove ${phone.name}?`} description="It loses access at once. To use it again, connect it with a new code."
        onConfirm={onRemove}
        trigger={<IconButton label={`Remove ${phone.name}`} variant="ghost"><Trash2 size={15} /></IconButton>} />
    </SettingsRow>
    <SettingsRow label="Name">
      <input key={phone.name} aria-label={`Name of ${phone.name}`} defaultValue={phone.name} maxLength={60} spellCheck={false} className={`${settingsFieldClassName} w-full sm:w-48`}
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
  </>
}

/** Lets the user's own phones use this computer's runtime. Loaded when opened. */
export function PhoneSettings({ account }: { account?: PhoneAccount }) {
  const [access, setAccess] = useState<PhoneAccess | null>(null)
  const [pairing, setPairing] = useState<{ link: string } | null>(null)
  const [sessions, setSessions] = useState<ChatSession[]>([])
  // What the account lists: null for nothing, undefined while not known.
  const [shared, setShared] = useState<string | null>()
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const run = async (work: () => Promise<void>) => {
    setError('')
    try { await work() } catch (reason) { setError(reason instanceof Error ? reason.message : 'Something went wrong.') }
  }

  useEffect(() => {
    let current = true
    fetchPhoneAccess().then(next => {
      if (!current) return
      if (sharedHost(next) === null) setShared(null)
      setAccess(next)
    })
      .catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'Could not load this page.') })
    return () => { current = false }
  }, [])

  const choosing = Boolean(access?.phones.some(phone => phone.sessions))
  useEffect(() => {
    if (!choosing) return
    const stop = new AbortController()
    fetchChats(undefined, stop.signal).then(all => setSessions(all.filter(session => session.kind !== 'subagent'))).catch(() => { /* the names stay hidden */ })
    return () => stop.abort()
  }, [choosing])

  // Only while something is about to change: the address, or a phone pairing.
  const waiting = Boolean(access?.on && (!access.ready || pairing || access.request || access.account))
  useEffect(() => {
    if (!waiting) return
    let current = true
    const timer = setInterval(() => {
      fetchPhoneAccess().then(next => {
        if (!current) return
        setAccess(next)
        if (!next.ready) setPairing(null)
        else if (next.request) setPairing(null)
      }).catch(() => { /* the next try may work */ })
    }, POLL_MS)
    return () => { current = false; clearInterval(timer) }
  }, [waiting])

  // The account follows what is true here, also when the address comes up later.
  const host = access ? sharedHost(access) : undefined
  const name = access?.name ?? ''
  const signedIn = Boolean(account?.signedIn)
  const share = account?.share
  useEffect(() => {
    if (!share || !signedIn || host === undefined || host === shared) return
    let current = true
    share(host, name).then(() => { if (current) setShared(host) })
      .catch(reason => { if (current) setError(`Could not update your Cloud account: ${reason instanceof Error ? reason.message : String(reason)}`) })
    return () => { current = false }
  }, [share, signedIn, host, name, shared])

  const connect = () => run(async () => {
    const code = await createPhoneCode()
    setCopied(false)
    setPairing({ link: code.link })
  })
  const answer = (number: string, accept: boolean) => run(async () => {
    try {
      setAccess(await answerPhone(number, accept))
    } catch (reason) {
      setAccess(await fetchPhoneAccess())
      throw reason
    }
  })
  // A code lasts minutes: take an old one off the screen instead of letting it fail.
  useEffect(() => {
    if (!pairing) return
    const timer = setTimeout(() => setPairing(null), 5 * 60_000 - 5000)
    return () => clearTimeout(timer)
  }, [pairing])

  return (
    <div className="space-y-8">
      <SettingsSection>
        <SettingsRow label="Use from your phone"
          description="Your phone connects straight to this computer through Tailscale, a free private network between your own devices. Nubols Cloud never sees your chats or your phone's key. Nubols keeps running in the background while this is on.">
          <Switch aria-label="Use from your phone" checked={access?.on ?? false} disabled={!access}
            onCheckedChange={on => {
              setPairing(null)
              setAccess(value => value && { ...value, on, ready: false, problem: null })
              void run(async () => {
                try {
                  setAccess(await setPhoneAccess(on, signedIn))
                } catch (reason) {
                  setAccess(await fetchPhoneAccess()) // what is true, not what was asked
                  throw reason
                }
              })
            }} />
        </SettingsRow>

        {access?.on && account && access.account !== undefined && (
          <SettingsRow label="Show in Nubols Cloud"
            description={signedIn || access.account
              ? 'Find this computer on nubols.com from your other devices, without a code. You still accept each device here. Your account keeps only this computer\'s name and Tailscale address.'
              : 'Sign in to Nubols Cloud first, in this list of connections.'}>
            <Switch aria-label="Show in Nubols Cloud" checked={access.account} disabled={!signedIn && !access.account}
              onCheckedChange={on => void run(async () => setAccess(await setPhoneAccount(on)))} />
          </SettingsRow>
        )}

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
          <SettingsRow label={<><Smartphone size={15} aria-hidden="true" />{access.request.name} wants to connect</>}
            description={<>Accept it only if your phone shows <strong className="font-semibold tabular-nums text-[var(--color-text-primary)]">{access.request.number}</strong>.</>}>
            <Button variant="ghost" size="small" onClick={() => void answer(access.request!.number, false)}>Refuse</Button>
            <Button variant="primary" size="small" onClick={() => void answer(access.request!.number, true)}>Accept</Button>
          </SettingsRow>
        )}

        {access?.ready && !pairing && !access.request && (
          <SettingsRow label="Connect a phone" description="Shows a code to scan. It works once, for five minutes.">
            <Button variant="secondary" size="small" onClick={() => void connect()}>Show code</Button>
          </SettingsRow>
        )}

        {access?.ready && pairing && (
          <div className="flex flex-col gap-5 py-3.5 sm:flex-row sm:items-center">
            <QrCode text={pairing.link} />
            <div className="min-w-0 space-y-3 text-ui-sm leading-5 text-[var(--color-text-muted)]">
              <ol className="list-decimal space-y-1.5 pl-4">
                <li>Install Tailscale on your phone and sign in with the same account as on this computer.</li>
                <li>Point the phone's camera at the code and open the link.</li>
                <li>Check that both screens show the same number, and accept it here.</li>
              </ol>
              <div className="flex gap-2">
                <Button variant="secondary" size="small" onClick={() => void run(async () => { await navigator.clipboard.writeText(pairing.link); setCopied(true) })}>
                  {copied ? 'Copied' : 'Copy link'}
                </Button>
                <Button variant="ghost" size="small" onClick={() => setPairing(null)}>Cancel</Button>
              </div>
            </div>
          </div>
        )}
      </SettingsSection>

      {access && access.phones.length > 0 && (
        <SettingsSection title="Your phones" description="A phone you do not use for 10 days is removed.">
          {access.phones.map(phone => (
            <PhoneRows key={phone.id} phone={phone} on={access.on} sessions={sessions}
              onChange={change => void run(async () => setAccess(await changePhone(phone.id, change)))}
              onRemove={() => void run(async () => setAccess(await removePhone(phone.id)))} />
          ))}
        </SettingsSection>
      )}
      {error && <p role="alert" className="text-ui-sm text-[var(--color-status-danger)]">{error}</p>}
    </div>
  )
}
