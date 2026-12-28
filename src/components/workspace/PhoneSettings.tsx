import { useEffect, useMemo, useState } from 'react'
import { Smartphone, Trash2 } from 'lucide-react'
import { Button, IconButton } from '#nubols/components/ui/button'
import { ConfirmPopover } from '#nubols/components/ui/confirm-popover'
import { SettingsPage, SettingsRow, SettingsSection } from '#nubols/components/ui/settings-layout'
import { Switch } from '#nubols/components/ui/switch'
import { openExternalUrl } from '#nubols/lib/externalLink'
import { createPhoneCode, fetchPhoneAccess, removePhone, setPhoneAccess, type PhoneAccess } from '#nubols/lib/phoneAccess'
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

/** Lets the user's own phones use this computer's runtime. Loaded when opened. */
export function PhoneSettings() {
  const [access, setAccess] = useState<PhoneAccess | null>(null)
  const [pairing, setPairing] = useState<{ link: string; known: string[] } | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const run = async (work: () => Promise<void>) => {
    setError('')
    try { await work() } catch (reason) { setError(reason instanceof Error ? reason.message : 'Something went wrong.') }
  }

  useEffect(() => {
    let current = true
    fetchPhoneAccess().then(next => { if (current) setAccess(next) })
      .catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'Could not load this page.') })
    return () => { current = false }
  }, [])

  // Only while something is about to change: the address, or a phone pairing.
  const waiting = Boolean(access?.on && (!access.ready || pairing))
  useEffect(() => {
    if (!waiting) return
    let current = true
    const timer = setInterval(() => {
      fetchPhoneAccess().then(next => {
        if (!current) return
        setAccess(next)
        if (!next.ready) setPairing(null)
        else setPairing(shown => shown && next.phones.some(phone => !shown.known.includes(phone.id)) ? null : shown)
      }).catch(() => { /* the next try may work */ })
    }, POLL_MS)
    return () => { current = false; clearInterval(timer) }
  }, [waiting])

  const connect = () => run(async () => {
    const code = await createPhoneCode()
    setCopied(false)
    setPairing({ link: code.link, known: access?.phones.map(phone => phone.id) ?? [] })
  })
  // A code lasts minutes: take an old one off the screen instead of letting it fail.
  useEffect(() => {
    if (!pairing) return
    const timer = setTimeout(() => setPairing(null), 5 * 60_000 - 5000)
    return () => clearTimeout(timer)
  }, [pairing])

  return (
    <SettingsPage title="Phone" description="Use Nubols on this computer from your phone, wherever you are.">
      <SettingsSection>
        <SettingsRow label="Use from your phone"
          description="Your phone connects straight to this computer through Tailscale, a free private network between your own devices. Nubols Cloud never sees your chats or your phone's key. Nubols keeps running in the background while this is on.">
          <Switch aria-label="Use from your phone" checked={access?.on ?? false} disabled={!access}
            onCheckedChange={on => {
              setPairing(null)
              setAccess(value => value && { ...value, on, ready: false, problem: null })
              void run(async () => {
                try {
                  setAccess(await setPhoneAccess(on))
                } catch (reason) {
                  setAccess(await fetchPhoneAccess()) // what is true, not what was asked
                  throw reason
                }
              })
            }} />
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

        {access?.ready && !pairing && (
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
              </ol>
              <p>Only scan it with your own phone: whoever does can use this computer like you.</p>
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
        <SettingsSection title="Your phones">
          {access.phones.map(phone => (
            <SettingsRow key={phone.id} label={<><Smartphone size={15} aria-hidden="true" />{phone.name}</>} description={access.on ? lastUsed(phone.seen) : 'Cannot connect while this is off'}>
              <ConfirmPopover title={`Remove ${phone.name}?`} description="It loses access at once. To use it again, connect it with a new code."
                onConfirm={() => void run(async () => setAccess(await removePhone(phone.id)))}
                trigger={<IconButton label={`Remove ${phone.name}`} variant="ghost"><Trash2 size={15} /></IconButton>} />
            </SettingsRow>
          ))}
        </SettingsSection>
      )}
      {error && <p role="alert" className="text-ui-sm text-[var(--color-status-danger)]">{error}</p>}
    </SettingsPage>
  )
}
