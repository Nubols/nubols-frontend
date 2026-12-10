import { PreviewTerminal } from './PreviewTerminal'
import { RuntimeUnavailable } from '../components/workspace/RuntimeUnavailable'
import RuntimeWorkspace from '../components/workspace/WorkspaceApp'
import { createMockRuntimePreview, isMockRuntimePreviewMode } from '../runtime/mockRuntime'
import { workspacePreviewScenario } from './scenarios'
import { Building2, Gauge, LayoutDashboard, LogOut, Terminal } from 'lucide-react'
import { PersonalDashboard } from '../dashboard/PersonalDashboard'
import { previewUsage } from './previewUsage'
import type { RuntimeIdentityMenuItem } from '../components/workspace/WorkspaceApp'

const scenario = workspacePreviewScenario(new URLSearchParams(window.location.search).get('preview'))
const preview = createMockRuntimePreview(isMockRuntimePreviewMode(scenario.value) ? scenario.value : scenario.workbenchView ? 'session' : 'workspace')

// An account menu like a hosted product passes in, with a usage flyout.
const identityMenuItems: RuntimeIdentityMenuItem[] = [
  { label: 'Usage', icon: <Gauge size={14} />, submenu: [{ label: 'OpenCode Go', onSelect: () => {} }] },
  { label: 'Add organization', icon: <Building2 size={14} />, onSelect: () => {}, separated: true },
  { label: 'Log out', icon: <LogOut size={14} />, onSelect: () => {}, tone: 'danger' },
]

// Sends a message through the real composer; the mock answers with a timed turn.
function ReplayButton() {
  const replay = () => {
    const textarea = document.querySelector<HTMLTextAreaElement>('textarea')
    if (!textarea) return
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(textarea, 'Replay a live turn')
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('button[aria-label="Send message"]')?.click())
  }
  return (
    <button
      type="button"
      onClick={replay}
      className="fixed right-16 top-3 z-[200] rounded-lg bg-[var(--color-surface-panel)] px-3 py-1.5 text-xs text-[var(--color-text-primary)] shadow-[var(--shadow-surface)] hover:bg-[var(--color-surface-hover)]"
    >
      Replay a live turn
    </button>
  )
}

export default function WorkspacePreview() {
  if (scenario.value === 'unavailable') {
    return <RuntimeUnavailable checking={false} onRetry={() => window.location.reload()} />
  }
  return <>
    <RuntimeWorkspace
      transport={preview.transport}
      {...preview.workspaceProps}
      initialSettingsSection={scenario.settingsSection}
      initialWorkbenchView={scenario.workbenchView}
      externalNavigation={[
        // The Dashboard a host adds, with made-up usage.
        { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={13} />, onSelect: () => {}, content: ({ active }) => <PersonalDashboard active={active} dataSource={previewUsage} /> },
        { id: 'terminal', label: 'Terminal', icon: <Terminal size={16} />, rightPanel: true, onSelect: () => {}, content: <PreviewTerminal /> },
      ]}
      {...(scenario.value === 'streaming' ? { identityLabel: 'Alex Morgan · Personal', identityInitial: 'A', identityMenuItems } : {})}
    />
    {(scenario.value === 'activity' || scenario.value === 'streaming') && <ReplayButton />}
  </>
}
