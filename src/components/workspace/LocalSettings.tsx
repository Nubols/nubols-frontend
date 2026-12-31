import { useEffect, useState, type ReactNode } from 'react'
import { FolderOpen } from 'lucide-react'
import { Button } from '../ui/button'
import { Switch } from '../ui/switch'
import { RuntimeModelSelector } from '../ui/runtime-model-selector'
import { SettingsPage, SettingsRow, SettingsSection } from '../ui/settings-layout'
import { FormMessage, Input } from '../ui/form'
import { displayWorkspaceFolder, savedWorkspaceFolder } from '../../lib/workspacePath'
import { defaultFolder, type LocalProfile } from '../../lib/localProfile'
import { fetchPhoneAccess, lastPhoneAccess, nameComputer, type PhoneAccount } from '../../lib/phoneAccess'
import type { ModelInfo, ReasoningEffort } from '../../lib/api'
import { rememberOwnMachine, type MachineLook } from '#nubols/lib/machineLook'
import { MachineIconPicker } from '../ui/agent-icon'
import type { SettingsMachine } from './SettingsMachines'
import type { RuntimeTransport } from '#nubols/runtime/transport'
import { getRuntimeHostServices } from '#nubols/runtime/hostServices'

export const SEND_MESSAGES_DESCRIPTION = 'Let a session list other sessions and send one a message, which can reply the same way. The message starts a turn there.'

export const HIDE_THINKING_DESCRIPTION = 'Don’t show what the model thinks before it answers. When off, replies from OpenAI models can appear all at once instead of as they are written.'
export const SUBAGENTS_DESCRIPTION = 'Let the agent delegate work to subagents that run in parallel. Each one uses its own tokens, so turn this on for large tasks only.'

/**
 * The General and Models settings of a machine. Every change applies at once:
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
  hideThinking,
  onHideThinkingChange,
  subagents,
  onSubagentsChange,
  sendMessages,
  onSendMessagesChange,
  phoneAccount,
  transport,
  machine,
  children,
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
  /** The runtime's hide_thinking setting; null until it is known. */
  hideThinking?: boolean | null
  onHideThinkingChange?: (enabled: boolean) => void
  /** The runtime's subagents setting; null until it is known. */
  subagents?: boolean | null
  onSubagentsChange?: (enabled: boolean) => void
  /** The runtime's send_message setting; null until it is known. */
  sendMessages?: boolean | null
  onSendMessagesChange?: (enabled: boolean) => void
  phoneAccount?: PhoneAccount
  /** Its runtime, when that is not the one in use. */
  transport?: RuntimeTransport
  /** The machine these belong to, whose icon can be chosen. */
  machine?: SettingsMachine
  /** More of the page. */
  children?: ReactNode
}) {
  const [draft, setDraft] = useState(profile)
  const [error, setError] = useState('')
  // The folder used while none is chosen.
  const ownFolder = defaultFolder(environment) ?? workspaceRoot
  const commit = (changed: LocalProfile) => {
    // An emptied folder is the machine's own one again, and shows it.
    const next = { ...changed, workspace: savedWorkspaceFolder(changed.workspace, ownFolder) }
    setDraft(next)
    try {
      onSave(next)
      setError('')
    } catch {
      setError('Could not save this preference on this device.')
    }
  }
  // This computer's own folder window, so only for its own settings.
  const chooseFolder = environment === 'local' ? getRuntimeHostServices().chooseDirectory : undefined
  const [choosing, setChoosing] = useState(false)
  const browse = async () => {
    setChoosing(true)
    try {
      const workspace = await chooseFolder?.()
      if (workspace) commit({ ...draft, workspace })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setChoosing(false)
    }
  }
  const folderField = (
    <Input
      id="settings-workspace-folder"
      placeholder={ownFolder ?? '/home/you/projects'}
      value={displayWorkspaceFolder(draft.workspace, ownFolder)}
      spellCheck={false}
      onChange={event => setDraft(value => ({ ...value, workspace: event.target.value }))}
      onBlur={() => { if (draft.workspace !== profile.workspace) commit(draft) }}
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
      className="font-mono sm:w-64"
    />
  )

  const status = error && <FormMessage tone="danger" role="alert">{error}</FormMessage>

  if (section === 'models') {
    return (
      <SettingsPage title="Sessions">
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
          {onHideThinkingChange && (
            <SettingsRow label="Hide thinking" description={HIDE_THINKING_DESCRIPTION}>
              {hideThinking != null && <Switch aria-label="Hide thinking" checked={hideThinking} onCheckedChange={onHideThinkingChange} />}
            </SettingsRow>
          )}
          {onSubagentsChange && (
            <SettingsRow label="Subagents" description={SUBAGENTS_DESCRIPTION}>
              {subagents != null && <Switch aria-label="Subagents" checked={subagents} onCheckedChange={onSubagentsChange} />}
            </SettingsRow>
          )}
          {onSendMessagesChange && (
            <SettingsRow label="Send messages between sessions" description={SEND_MESSAGES_DESCRIPTION}>
              {sendMessages != null && <Switch aria-label="Send messages between sessions" checked={sendMessages} onCheckedChange={onSendMessagesChange} />}
            </SettingsRow>
          )}
        </SettingsSection>
        {status}
        {children}
      </SettingsPage>
    )
  }

  const currentFolder = chatFolder && displayWorkspaceFolder(chatFolder, workspaceRoot)
  return (
    <SettingsPage title="General">
      <SettingsSection>
        {environment === 'local' && <MachineName account={phoneAccount} transport={transport} />}
        {machine?.onLook && <MachineLookRow look={machine.look} fallback={environment === 'local' ? 'laptop' : 'cloud'} onLook={machine.onLook} here={environment !== 'local'} />}
        <SettingsRow
          label="Folder for new chats"
          htmlFor="settings-workspace-folder"
          description={<>
            {environment === 'local' ? 'Where new chats start.' : 'Where new chats start on that machine. Kept on this device.'}
            {!ownFolder && ' “.” is the folder Nubols started in.'}
            {currentFolder && <> This chat uses <code className="break-all">{currentFolder}</code>.</>}
          </>}
        >
          {chooseFolder ? <div className="flex w-full items-center gap-2 sm:w-auto">
            <Button variant="secondary" disabled={choosing} onClick={() => { void browse() }}><FolderOpen size={13} />Browse</Button>
            {folderField}
          </div> : folderField}
        </SettingsRow>
        {onWelcome && (
          <SettingsRow label="Welcome setup" description="Machine name, providers and default model, step by step.">
            <Button variant="secondary" size="small" onClick={onWelcome}>Run again</Button>
          </SettingsRow>
        )}
      </SettingsSection>
      {status}
      {children}
    </SettingsPage>
  )
}

/** The icon shown beside a machine's name. */
function MachineLookRow({ look, fallback, onLook, here }: { look?: MachineLook; fallback: 'laptop' | 'cloud'; onLook: NonNullable<SettingsMachine['onLook']>; /** Kept on this device only. */ here: boolean }) {
  const [error, setError] = useState('')
  const save = async (change: MachineLook) => {
    try { await onLook({ ...look, ...change }); setError('') } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save the icon.') }
  }
  return <SettingsRow label="Machine icon" description={error ? <FormMessage tone="danger" role="alert">{error}</FormMessage>
    : here ? 'Shown beside its name on this device.' : 'Shown beside its name, also on your other devices.'}>
    <MachineIconPicker look={look} fallback={fallback} onChange={change => void save(change)} />
  </SettingsRow>
}

/** This computer's name on the owner's other devices. Only where another device can connect. */
function MachineName({ account, transport }: { account?: PhoneAccount; transport?: RuntimeTransport }) {
  // As last known, or its space until the machine answers; an older one has no name to set.
  const [first] = useState(() => lastPhoneAccess(transport)?.name)
  const [saved, setSaved] = useState<string | null>(first ?? null)
  const [name, setName] = useState(first ?? '')
  const [none, setNone] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    fetchPhoneAccess(transport).then(access => {
      if (!current) return
      if (access.name === undefined) { setNone(true); return }
      setSaved(access.name)
      // Not what is being typed.
      setName(typed => typed === (first ?? '') ? access.name! : typed)
    }).catch(() => { if (current && first === undefined) setNone(true) })
    return () => { current = false }
  }, [transport, first])
  if (none) return null
  const save = async () => {
    if (saved === null || name.trim() === saved) return
    try {
      const access = await nameComputer(name.trim(), account, transport)
      rememberOwnMachine(access)
      const next = access.name ?? ''
      setSaved(next)
      setName(next)
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save the name.') }
  }
  return (
    <SettingsRow label="Machine name" htmlFor="settings-machine-name" description={error ? <FormMessage tone="danger" role="alert">{error}</FormMessage> : 'What your other devices call this machine.'}>
      <Input id="settings-machine-name" placeholder={saved === null ? undefined : 'Home PC'} disabled={saved === null} value={name} maxLength={60} autoComplete="off" spellCheck={false}
        onChange={event => setName(event.target.value)} onBlur={() => void save()}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
        className="sm:w-64" />
    </SettingsRow>
  )
}
