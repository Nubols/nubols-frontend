import { useState } from 'react'
import { PreviewTerminal } from './PreviewTerminal'
import { RuntimeUnavailable } from '../components/workspace/RuntimeUnavailable'
import RuntimeWorkspace from '../components/workspace/WorkspaceApp'
import { createMockRuntimePreview, isMockRuntimePreviewMode } from '../runtime/mockRuntime'
import { createLocalRuntimeTransport, type RuntimeTransport } from '../runtime/transport'
import type { RuntimeDirectory } from '../components/layout/RuntimeSessions'
import { workspacePreviewScenario } from './scenarios'
import { Building2, Gauge, LayoutDashboard, LogOut, Terminal } from 'lucide-react'
import { PersonalDashboard } from '../dashboard/PersonalDashboard'
import { previewUsage } from './previewUsage'
import type { RuntimeIdentityMenuItem } from '../components/workspace/WorkspaceApp'

const params = new URLSearchParams(window.location.search)
const scenario = workspacePreviewScenario(params.get('preview'))
const preview = createMockRuntimePreview(isMockRuntimePreviewMode(scenario.value) ? scenario.value : scenario.workbenchView ? 'session' : 'workspace')
// `?runtime=<token>`: a real runtime behind the dev server's /api proxy
// (NUBOLS_E2E_RUNTIME), for end-to-end tests.
const runtimeToken = params.get('runtime')
const transport = runtimeToken ? createLocalRuntimeTransport({ origin: '/api', token: runtimeToken }) : preview.transport

// `?runtimes=1`: connected to a cloud runtime, with this computer's sessions
// listed below (stored file names, as an older runtime reports them).
function peerTransport(): RuntimeTransport {
  const base = createMockRuntimePreview('workspace').transport
  const names = ['Bubblewrap_sandboxing_and_OS-level_monitoring_for_Bash_agents', 'Why_casinos_ban_blackjack_card_counting%3A_Unfair_advantage', 'Fortnite_Final_Event_Chest_Hours_and_x10_Token_Drop_Rate']
  return {
    ...base,
    async request(path, init) {
      if (!path.startsWith('/chats')) return base.request(path, init)
      const now = Date.now()
      return new Response(JSON.stringify({ chats: names.map((name, index) => ({ name, display_name: name, cwd: index === 0 ? '/home/me/sandbox' : '/home/me', workspace_root: '/home/me', updated_at_ms: now - index * 60000 })) }), { headers: { 'Content-Type': 'application/json' } })
    },
  }
}
const runtimeDirectory: RuntimeDirectory | undefined = params.get('runtimes') ? {
  id: 'cloud',
  label: 'Nubols Cloud',
  manage: () => {},
  select: () => {},
  peers: [{ id: 'local', label: 'Local', transport: peerTransport() }],
  order: ['local', 'cloud'],
  open: () => {},
} : undefined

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

/** Types into the real composer and sends, as the user would. */
function sendThroughComposer(text: string) {
  const textarea = document.querySelector<HTMLTextAreaElement>('textarea')
  if (!textarea) return
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(textarea, text)
  textarea.dispatchEvent(new Event('input', { bubbles: true }))
  requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('button[aria-label="Send message"], button[aria-label="Queue message"]')?.click())
}

/**
 * Starts the fake model's scenarios (tests/e2e/fakeModel.ts) on a real
 * runtime. Messages go through the composer into the open chat; while the
 * agent works they queue, and Steer in the queue sends them into the run.
 */
// The playground records the chat's event log from page load (Copy log).
if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('runtime')) {
  const w = window as unknown as { __chatLog?: unknown[][] }
  w.__chatLog ??= []
}

function PlaygroundPanel({ token }: { token: string }) {
  const [open, setOpen] = useState(true)
  const fireHook = () => void fetch('/api/webhook/play', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ note: `fired at ${new Date().toLocaleTimeString()}` }),
  })
  const actions: [string, () => void][] = [
    ['Many tools', () => sendThroughComposer('Run the tools tour')],
    ['Long answer', () => sendThroughComposer('Please write a long answer')],
    ['Background job', () => sendThroughComposer('Start a background job')],
    ['Short reply', () => sendThroughComposer('Hello there')],
    ['Fire hook', fireHook],
    // The chat's event log (useChat), for reporting what happened in a run.
    ['Copy log', () => void navigator.clipboard.writeText(JSON.stringify((window as unknown as { __chatLog?: unknown[] }).__chatLog ?? []))],
  ]
  return (
    <div className="fixed right-16 top-3 z-[200] flex flex-col items-end gap-1 text-xs">
      <button type="button" onClick={() => setOpen(value => !value)}
        className="rounded-lg bg-[var(--color-surface-panel)] px-3 py-1.5 text-[var(--color-text-primary)] shadow-[var(--shadow-surface)]">
        Playground {open ? '▴' : '▾'}
      </button>
      {open && actions.map(([label, run]) => (
        <button key={label} type="button" onClick={run}
          className="rounded-lg bg-[var(--color-surface-panel)] px-3 py-1.5 text-[var(--color-text-secondary)] shadow-[var(--shadow-surface)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]">
          {label}
        </button>
      ))}
    </div>
  )
}

export default function WorkspacePreview() {
  if (scenario.value === 'unavailable') {
    return <RuntimeUnavailable checking={false} onRetry={() => window.location.reload()} />
  }
  return <>
    <RuntimeWorkspace
      transport={transport}
      {...(runtimeToken ? {} : preview.workspaceProps)}
      initialSettingsSection={scenario.settingsSection}
      runtimeDirectory={runtimeDirectory}
      initialWorkbenchView={scenario.workbenchView}
      externalNavigation={[
        // The Dashboard a host adds, with made-up usage.
        { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={13} />, onSelect: () => {}, content: ({ active }) => <PersonalDashboard active={active} dataSource={previewUsage} /> },
        { id: 'terminal', label: 'Terminal', icon: <Terminal size={16} />, rightPanel: true, onSelect: () => {}, content: <PreviewTerminal /> },
      ]}
      {...(scenario.value === 'streaming' ? { identityLabel: 'Alex Morgan · Personal', identityInitial: 'A', identityMenuItems } : {})}
    />
    {!runtimeToken && (scenario.value === 'activity' || scenario.value === 'streaming') && <ReplayButton />}
    {runtimeToken && <PlaygroundPanel token={runtimeToken} />}
  </>
}
