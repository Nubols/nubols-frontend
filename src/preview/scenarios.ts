import type { RuntimeWorkspaceProps } from '../runtime/workspace'

type WorkspacePreviewScenario = {
  value: string
  label: string
  workbenchView?: RuntimeWorkspaceProps['initialWorkbenchView']
  settingsSection?: RuntimeWorkspaceProps['initialSettingsSection']
}

const workspace: WorkspacePreviewScenario = { value: 'workspace', label: 'Workspace' }

export const workspacePreviewScenarios: WorkspacePreviewScenario[] = [
  { value: 'session', label: 'Chat and composer' },
  { value: 'appearance', label: 'Settings · Appearance', settingsSection: 'appearance' },
  { value: 'providers', label: 'Settings · Providers', settingsSection: 'providers' },
  { value: 'models', label: 'Settings · Models', settingsSection: 'models' },
  { value: 'general', label: 'Settings · General', settingsSection: 'general' },
  { value: 'workspace-settings', label: 'Settings · Workspace', settingsSection: 'workspace' },
  { value: 'files', label: 'Workspace tools · Files', workbenchView: 'files' },
  { value: 'review', label: 'Workspace tools · Review', workbenchView: 'review' },
  { value: 'system-prompt', label: 'Workspace tools · System prompt', workbenchView: 'system-prompt' },
  { value: 'terminal', label: 'Workspace tools · Terminal', workbenchView: 'terminal' },
  workspace,
  { value: 'empty', label: 'Empty workspace' },
  { value: 'unavailable', label: 'Runtime unavailable' },
  { value: 'agents', label: 'Agents' },
  { value: 'capabilities', label: 'Capabilities' },
  { value: 'settings', label: 'Agent editor' },
  { value: 'dialog', label: 'Delete session confirmation' },
  { value: 'events', label: 'Chat events' },
  { value: 'approval', label: 'Tool approval' },
  { value: 'activity', label: 'Tool and hook activity' },
  { value: 'streaming', label: 'Streaming answer and usage' },
]

export function workspacePreviewScenario(value: string | null): WorkspacePreviewScenario {
  return workspacePreviewScenarios.find(scenario => scenario.value === value) ?? workspace
}
