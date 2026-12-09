import { useState } from 'react'
import { Button } from '../ui/button'
import { RuntimeModelSelector } from '../ui/runtime-model-selector'
import { SettingsPage, SettingsRow, SettingsSection } from '../ui/settings-layout'
import { settingsFieldClassName } from '../ui/settings-field'
import type { LocalProfile } from '../../lib/localProfile'
import type { ModelInfo, ReasoningEffort } from '../../lib/api'

/**
 * General, Models and Workspace settings. Every change applies at once:
 * choices immediately, text fields when you leave them or press Enter.
 */
export function LocalSettings({
  section,
  environment = 'local',
  profile,
  models,
  workspace,
  onSave,
  onWelcome,
  runtimeModel,
  runtimeEffort,
}: {
  section: string
  environment?: 'local' | 'remote'
  profile: LocalProfile
  models: ModelInfo[]
  runtimeModel: string
  runtimeEffort: ReasoningEffort
  workspace: string
  onSave: (profile: LocalProfile) => void
  onWelcome?: () => void
}) {
  const [draft, setDraft] = useState(profile)
  const [error, setError] = useState('')
  const commit = (next: LocalProfile) => {
    setDraft(next)
    try {
      onSave({ ...next, name: next.name.trim(), workspace: next.workspace.trim() || '.' })
      setError('')
    } catch {
      setError('Could not save this preference on this device.')
    }
  }
  const textField = (field: 'name' | 'workspace', props: { id: string; placeholder?: string; mono?: boolean; maxLength?: number; autoComplete?: string }) => (
    <input
      id={props.id}
      placeholder={props.placeholder}
      value={draft[field]}
      maxLength={props.maxLength}
      autoComplete={props.autoComplete}
      spellCheck={false}
      onChange={event => setDraft(value => ({ ...value, [field]: event.target.value }))}
      onBlur={() => { if (draft[field] !== profile[field]) commit(draft) }}
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
      className={`${settingsFieldClassName} w-full sm:w-64 ${props.mono ? 'font-mono' : ''}`}
    />
  )

  const status = error && <p role="alert" className="text-[12px] text-[var(--color-status-danger)]">{error}</p>

  if (section === 'models') {
    return (
      <SettingsPage title="Models">
        <SettingsSection>
          <SettingsRow label="Default model" description="New chats start with this model and effort. Existing chats keep theirs.">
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
        </SettingsSection>
        {status}
      </SettingsPage>
    )
  }

  if (section === 'workspace') {
    return (
      <SettingsPage title="Workspace">
        <SettingsSection>
          <SettingsRow
            label="Folder for new chats"
            htmlFor="settings-workspace-folder"
            description={<>A folder on the machine running Nubols; “.” is the folder it started in. This chat uses <code className="break-all">{workspace}</code>.</>}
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
