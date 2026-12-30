// Serve with `bun run dev`, then open /tests/phoneSidebar.browser.html on a phone or a phone-sized window with touch.
// The workspace on a phone: swipe right anywhere for the sidebar, left to close it.
import { LayoutDashboard, Cloud, Monitor } from 'lucide-react'
import { createRoot } from 'react-dom/client'
import WorkspaceApp from '../src/components/workspace/WorkspaceApp'
import { NebulaBackground } from '../src/components/shader/NebulaBackground'
import { PersonalDashboard } from '../src/dashboard/PersonalDashboard'
import { runtimeUsageDataSource } from '../src/dashboard/runtimeUsage'
import { createMockRuntimeTransport } from '../src/runtime/mockRuntime'
import '../src/index.css'

const mock = createMockRuntimeTransport()
const usage = runtimeUsageDataSource(mock, 'cloud')
createRoot(document.getElementById('root')!).render(<>
  <NebulaBackground />
  <WorkspaceApp transport={mock} environment="remote" enableWelcome={false}
    externalNavigation={[{ id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={15} />, background: 'shader', onSelect: () => {}, content: ({ active }) => <PersonalDashboard active={active} dataSource={usage} /> }]}
    runtimeDirectory={{ id: 'cloud', label: 'Nubols Cloud', icon: <Cloud />, device: { label: 'My phone', icon: <Monitor /> }, manage: () => {}, add: () => {}, peers: [], open: () => {}, select: () => {} }} />
</>)
