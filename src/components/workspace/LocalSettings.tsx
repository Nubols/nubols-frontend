import { useState } from 'react'
import { Button } from '../ui/button'
import { Switch } from '../ui/switch'
import { RuntimeModelSelector } from '../ui/runtime-model-selector'
import { SettingsPage, SettingsRow, SettingsSection } from '../ui/settings-layout'
import { settingsFieldClassName } from '../ui/settings-field'
import { displayWorkspaceFolder, savedWorkspaceFolder } from '../../lib/workspacePath'
import type { LocalProfile } from '../../lib/localProfile'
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
}) {
  const [draft, setDraft] = useState(profile)
  const [error, setError] = useState('')
  const commit = (next: LocalProfile) => {
    setDraft(next)
    try {
      onSave({ ...next, name: next.name.trim(), workspace: savedWorkspaceFolder(next.workspace, workspaceRoot) })
      setError('')
    } catch {
      setError('Could not save this preference on this device.')
    }
  }
  const textField = (field: 'name' | 'workspace', props: { id: string; placeholder?: string; mono?: boolean; maxLength?: number; autoComplete?: string }) => (
    <input
      id={props.id}
      placeholder={props.placeholder}
      value={field === 'workspace' ? displayWorkspaceFolder(draft.workspace, workspaceRoot) : draft[field]}
      maxLength={props.maxLength}
      autoComplete={props.autoComplete}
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
          <SettingsRow label="Your name" htmlFor="settings-name" description="Shown in the app. Saved on this device and never sent to models.">
            {textField('name', { id: 'settings-name', placeholder: 'Enter your name', maxLength: 80, autoComplete: 'given-name' })}
          </SettingsRow>
        )}
        {onWelcome && (
          <SettingsRow label="Welcome setup" description="Your name, providers and default model, step by step.">
            <Button variant="secondary" size="compact" onClick={onWelcome}>Run again</Button>
          </SettingsRow>
        )}
      </SettingsSection>
      {status}
    </SettingsPage>
  )
}
