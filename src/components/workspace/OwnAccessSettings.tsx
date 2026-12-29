import { useState, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { IconButton } from '#nubols/components/ui/button'
import { ConfirmPopover } from '#nubols/components/ui/confirm-popover'
import { FormMessage } from '#nubols/components/ui/form'
import { SettingsPage, SettingsRow, SettingsSection } from '#nubols/components/ui/settings-layout'

/**
 * Settings, Remote controls, while on a machine controlled from here: this
 * device's own access, and where the others are managed. No remote control sees
 * or changes the others, so that a lost one cannot let anyone in.
 */
export function OwnAccessSettings({ machine, icon, label, access, removal, onRemove, others, action }: {
  machine: string
  icon: ReactNode
  /** What this is: "This device", "This app". */
  label: string
  /** What it can do there. */
  access: ReactNode
  /** What removing it does. */
  removal: string
  onRemove: () => Promise<void>
  /** Where the others are managed. */
  others: ReactNode
  /** A way to get there, when there is one. */
  action?: ReactNode
}) {
  const [error, setError] = useState('')
  const remove = `Remove ${label.toLowerCase()}`
  return (
    <SettingsPage title="Remote controls" description={`The devices that can control Nubols on ${machine}.`}>
      <SettingsSection>
        <SettingsRow label={<>{icon}{label}</>} description={access}>
          <ConfirmPopover title={`${remove}?`} description={removal} confirmLabel="Remove"
            onConfirm={() => { setError(''); onRemove().catch(reason => setError(reason instanceof Error ? reason.message : String(reason))) }}
            trigger={<IconButton label={remove} variant="ghost"><Trash2 size={15} /></IconButton>} />
        </SettingsRow>
        <SettingsRow label="Other devices" description={others}>{action}</SettingsRow>
      </SettingsSection>
      {error && <FormMessage tone="danger" role="alert">{error}</FormMessage>}
    </SettingsPage>
  )
}
