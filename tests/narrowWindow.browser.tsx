// Serve with `bun run dev`, then open /tests/narrowWindow.browser.html (add ?mac for its buttons at the left).
// The workspace in a desktop app's window: below 880px both sidebars cover the chat.
import { useState } from 'react'
import { LayoutDashboard, Minus, PanelLeft, Square, X } from 'lucide-react'
import { createRoot } from 'react-dom/client'
import WorkspaceApp from '../src/components/workspace/WorkspaceApp'
import { NebulaBackground } from '../src/components/shader/NebulaBackground'
import { PersonalDashboard } from '../src/dashboard/PersonalDashboard'
import { runtimeUsageDataSource } from '../src/dashboard/runtimeUsage'
import { windowChromeStyle } from '../src/lib/windowChrome'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import '../src/index.css'

const mac = location.search.includes('mac')
const mock = createMockRuntimeTransport()
const usage = runtimeUsageDataSource(mock, 'local')

export function Window() {
  const [tools, setTools] = useState<{ open: boolean; toggle: () => void } | null>(null)
  return <div className="contents" style={windowChromeStyle(mac ? 'controls-left' : 'controls-right', { extraRightControls: tools ? 1 : 0 })}>
    <header data-runtime-window-chrome className="pointer-events-none fixed inset-x-0 top-0 z-[130] flex h-9 items-center justify-end text-[var(--color-text-primary)]">
      {mac && <span className="absolute left-3 flex gap-2">{['#ff5f57', '#febc2e', '#28c840'].map(color => <i key={color} className="size-3 rounded-full" style={{ background: color }} />)}</span>}
      {tools && <button aria-label={tools.open ? 'Close workspace tools' : 'Open workspace tools'} onClick={tools.toggle} className="pointer-events-auto grid h-9 w-11 place-items-center"><PanelLeft size={14} className="rotate-180" /></button>}
      {!mac && [Minus, Square, X].map((Icon, index) => <span key={index} className="grid h-9 w-11 place-items-center"><Icon size={14} /></span>)}
    </header>
    <WorkspaceApp transport={mock} environment="local" enableWelcome={false} onWorkspaceToolsChange={setTools}
      externalNavigation={[{ id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={15} />, background: 'shader', onSelect: () => {}, content: ({ active }) => <PersonalDashboard active={active} dataSource={usage} /> }]} />
  </div>
}
createRoot(document.getElementById('root')!).render(<><NebulaBackground /><Window /></>)
