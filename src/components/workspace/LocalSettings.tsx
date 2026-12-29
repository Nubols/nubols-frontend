import { useEffect, useState } from 'react'
import { Button } from '../ui/button'
import { Switch } from '../ui/switch'
import { RuntimeModelSelector } from '../ui/runtime-model-selector'
import { SettingsPage, SettingsRow, SettingsSection } from '../ui/settings-layout'
import { settingsFieldClassName } from '../ui/settings-field'
import { displayWorkspaceFolder, savedWorkspaceFolder } from '../../lib/workspacePath'
import type { LocalProfile } from '../../lib/localProfile'
import { fetchPhoneAccess, nameComputer, type PhoneAccount } from '../../lib/phoneAccess'
import type { ModelInfo, ReasoningEffort } from '../../lib/api'

export const SEND_MESSAGES_DESCRIPTION = 'Let a session list other sessions and send one a message, which can reply the same way. The message starts a turn there.'

export const SUBAGENTS_DESCRIPTION = 'Let the agent delegate work to subagents that run in parallel. Each one uses its own tokens, so turn this on for large tasks only.'

/**
 * General, Models and Workspace settings. Every change applies at once:
 * choices immediately, text fields when you leave them or press Enter.
 */
export function LocalSettings({
  section,
  environment = 'local',
  profile,
  models,
  workspaceRoot,
  chatFolder,
  onSave,
  onWelcome,
  runtimeModel,
  runtimeEffort,
  subagents,
  onSubagentsChange,
  sendMessages,
  onSendMessagesChange,
  phoneAccount,
}: {
  section: string
  environment?: 'local' | 'remote'
  profile: LocalProfile
  models: ModelInfo[]
  runtimeModel: string
  runtimeEffort: ReasoningEffort
  /** The runtime's own folder; undefined when it does not report it. */
  workspaceRoot?: string
  /** The open chat's folder. */
  chatFolder?: string
  onSave: (profile: LocalProfile) => void
  onWelcome?: () => void
  /** The runtime's subagents setting; null until it is known. */
  subagents?: boolean | null
  onSubagentsChange?: (enabled: boolean) => void
  /** The runtime's send_message setting; null until it is known. */
  sendMessages?: boolean | null
  onSendMessagesChange?: (enabled: boolean) => void
  phoneAccount?: PhoneAccount
}) {
  const [draft, setDraft] = useState(profile)
  const [error, setError] = useState('')
  const commit = (next: LocalProfile) => {
    setDraft(next)
    try {
      onSave({ ...next, workspace: savedWorkspaceFolder(next.workspace, workspaceRoot) })
      setError('')
    } catch {
      setError('Could not save this preference on this device.')
    }
  }
  const textField = (field: 'workspace', props: { id: string; mono?: boolean }) => (
    <input
      id={props.id}
      value={displayWorkspaceFolder(draft.workspace, workspaceRoot)}
      spellCheck={false}
      onChange={event => setDraft(value => ({ ...value, [field]: event.target.value }))}
      onBlur={() => { if (draft[field] !== profile[field]) commit(draft) }}
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
      className={`${settingsFieldClassName} w-full sm:w-64 ${props.mono ? 'font-mono' : ''}`}
    />
  )

  const status = error && <p role="alert" className="text-ui-sm text-[var(--color-status-danger)]">{error}</p>

  if (section === 'models') {
    return (
      <SettingsPage title="Models">
        <SettingsSection>
          <SettingsRow label="Default model" description="New chats start with this model and effort, those of the Default agent. Existing chats keep theirs.">
            <div className="w-full sm:w-64">
              <RuntimeModelSelector
                appearance="field"
                models={models}
                model={draft.defaultModel || runtimeModel}
                modelOverride={draft.defaultModel || null}
                inheritedModel={runtimeModel}
                reasoningEffort={draft.defaultEffort ?? runtimeEffort}
                reasoningEffortOverride={draft.defaultEffort}
                inheritedReasoningEffort={runtimeEffort}
                onSwitchModel={choice => commit({ ...draft, defaultModel: choice === 'default' ? '' : choice, defaultEffort: null })}
                onSwitchReasoningEffort={choice => commit({ ...draft, defaultEffort: choice === 'default' ? null : choice })}
              />
            </div>
          </SettingsRow>
          {onSubagentsChange && (
            <SettingsRow label="Subagents" description={SUBAGENTS_DESCRIPTION}>
              <Switch aria-label="Subagents" checked={subagents ?? false} disabled={subagents == null} onCheckedChange={onSubagentsChange} />
            </SettingsRow>
          )}
          {onSendMessagesChange && (
            <SettingsRow label="Send messages between sessions" description={SEND_MESSAGES_DESCRIPTION}>
              <Switch aria-label="Send messages between sessions" checked={sendMessages ?? false} disabled={sendMessages == null} onCheckedChange={onSendMessagesChange} />
            </SettingsRow>
          )}
        </SettingsSection>
        {status}
      </SettingsPage>
    )
  }

  if (section === 'workspace') {
    const currentFolder = chatFolder && displayWorkspaceFolder(chatFolder, workspaceRoot)
    return (
      <SettingsPage title="Workspace">
        <SettingsSection>
          <SettingsRow
            label="Folder for new chats"
            htmlFor="settings-workspace-folder"
            description={<>
              A folder on the machine running Nubols.
              {!workspaceRoot && ' “.” is the folder it started in.'}
              {currentFolder && <> This chat uses <code className="break-all">{currentFolder}</code>.</>}
            </>}
          >
            {textField('workspace', { id: 'settings-workspace-folder', mono: true })}
          </SettingsRow>
        </SettingsSection>
        {status}
      </SettingsPage>
    )
  }

  return (
    <SettingsPage title="General">
      <SettingsSection>
        {environment === 'remote' ? (
          <SettingsRow
            label="Preferences"
            description="Model and starting-folder preferences apply to new chats in this workspace. They are saved in this browser and do not change your account."
          />
        ) : (
          <MachineName account={phoneAccount} />
        )}
        {onWelcome && (
          <SettingsRow label="Welcome setup" description="Machine name, providers and default model, step by step.">
            <Button variant="secondary" size="small" onClick={onWelcome}>Run again</Button>
          </SettingsRow>
        )}
      </SettingsSection>
      {status}
    </SettingsPage>
  )
}

/** This computer's name on the owner's other devices. Only where another device can connect. */
function MachineName({ account }: { account?: PhoneAccount }) {
  const [saved, setSaved] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    fetchPhoneAccess().then(access => {
      if (!current || access.name === undefined) return
      setSaved(access.name)
      setName(access.name)
    }).catch(() => { /* this runtime has no name to set */ })
    return () => { current = false }
  }, [])
  if (saved === null) return null
  const save = async () => {
    if (name.trim() === saved) return
    try {
      const next = (await nameComputer(name.trim(), account)).name ?? ''
      setSaved(next)
      setName(next)
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save the name.') }
  }
  return (
    <SettingsRow label="Machine name" htmlFor="settings-machine-name" description={error || 'What your other devices call this machine.'}>
      <input id="settings-machine-name" placeholder="Home PC" value={name} maxLength={60} autoComplete="off" spellCheck={false}
        onChange={event => setName(event.target.value)} onBlur={() => void save()}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
        className={`${settingsFieldClassName} w-full sm:w-64`} />
    </SettingsRow>
  )
}
