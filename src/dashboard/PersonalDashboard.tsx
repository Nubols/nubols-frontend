import { useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { BarChart3, BookOpen } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { ContentContainer, PageHeader } from './components'
import { WorkspaceCard } from '../components/ui/workspace-card'
import { Badge } from '../components/ui/badge'
import { PhonePage } from '../components/ui/phone-page'
import { usePhone } from '../hooks/usePhone'
import { UsageDashboard } from './UsageDashboard'
import { DashboardMachinesContext, UsageRequestContext } from './dashboardRequest'
import { allMachinesDataSource } from './allMachines'
import { runtimeUsageDataSource } from './runtimeUsage'
import { MachineMenu, type SettingsMachine } from '../components/workspace/SettingsMachines'
import { useOffline } from '../hooks/useConnection'
import { useListedMachines } from '../hooks/useListedMachines'
import { openExternalUrl } from '../lib/externalLink'
import type { UsageDataSource } from './usage'

export interface PersonalDashboardProps {
  active?: boolean
  dataSource: UsageDataSource
  description?: string
  onOpenSession?: (id: string) => void
  /** Retained for host compatibility; chat creation is not a dashboard action. */
  onNewChat?: () => void
  onBackgroundChange?: (overShader: boolean) => void
  documentationUrl?: string
  additionalCards?: { id: string; title: string; description: string; icon: ReactNode; onSelect: () => void }[]
}

export function PersonalDashboard({ active = true, dataSource, description = 'Your activity and usage.', onBackgroundChange, documentationUrl = 'https://nubols.com/docs', additionalCards = [] }: PersonalDashboardProps) {
  const usageRequest = useContext(UsageRequestContext)
  const [handledRequest, setHandledRequest] = useState(usageRequest)
  const [view, setView] = useState<'overview' | 'usage'>(usageRequest ? 'usage' : 'overview')
  if (usageRequest !== handledRequest) {
    setHandledRequest(usageRequest)
    if (usageRequest) setView('usage')
  }
  const [error, setError] = useState('')
  const reducedMotion = useReducedMotion()
  const phone = usePhone()
  const overviewRef = useRef<HTMLDivElement>(null)
  // On a phone, Usage is a page that covers the overview, also when it was opened from elsewhere.
  const instead = view === 'usage' && !phone
  const close = () => setView('overview')
  useEffect(() => { onBackgroundChange?.(!instead) }, [onBackgroundChange, instead])
  const cards = [
    { id: 'usage', title: 'Usage', description: 'Tokens, model activity, and estimated costs.', icon: <BarChart3 size={15} />, onSelect: () => setView('usage') },
    { id: 'documentation', title: 'Documentation', description: 'Open product, runtime, API, and administration documentation.', icon: <BookOpen size={15} />, onSelect: () => {
      setError('')
      void openExternalUrl(documentationUrl).catch(() => setError('Could not open documentation. Please open the link below.'))
    } },
    ...additionalCards,
  ]
  return <div data-workspace-surface={instead ? 'page' : 'shader'} className={`relative h-full min-w-0 flex-1 overflow-hidden ${instead ? 'bg-[var(--color-surface-page)]' : 'bg-transparent'}`} style={{ '--caption-scroll-inset': 'var(--desktop-titlebar-height,0px)' } as CSSProperties}>
    <div ref={overviewRef} className="caption-scroll-viewport h-full overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">
      {instead ? <MachinesUsage dataSource={dataSource} onClose={close} /> : <ContentContainer asChild gutter="workspace" spacing="page" width="workspace">
        <motion.main
          key={active ? 'active' : 'inactive'}
          initial={reducedMotion ? false : { opacity: 0, y: 6, filter: 'blur(2px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
        <PageHeader title="Dashboard" description={description} />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {cards.map(card => <WorkspaceCard key={card.id} icon={card.icon} title={card.title} badge={card.id === 'documentation' ? <Badge>External</Badge> : undefined} description={card.description} role="button" tabIndex={0} onClick={card.onSelect} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); card.onSelect() } }} />)}
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-[var(--color-text-muted)]">{error} <a href={documentationUrl} target="_blank" rel="noopener noreferrer" className="underline">Documentation</a></p>}
        </motion.main>
      </ContentContainer>}
    </div>
    {phone && <PhonePage open={view === 'usage'} title="Usage" backLabel="Back to Dashboard" under={overviewRef} unsaved={false} onBack={close}><MachinesUsage inPage dataSource={dataSource} /></PhonePage>}
  </div>
}

const NONE: SettingsMachine[] = []

/** The usage of all the machines the workspace lists, or of one of them. */
function MachinesUsage({ dataSource, onClose, inPage }: { dataSource: UsageDataSource; onClose?: () => void; inPage?: boolean }) {
  const context = useContext(DashboardMachinesContext)
  const listed = context?.machines ?? NONE
  const current = context?.current
  // The hosts list them anew on every render; these change when a machine does.
  const machines = useListedMachines(listed)
  const offline = useOffline(machines.map(machine => machine.id))
  const [chosen, setChosen] = useState<string | null>(null)
  const [plansChosen, setPlansChosen] = useState<string | null>(null)
  const sources = useMemo(() => machines.map(machine => ({
    id: machine.id, label: machine.label, offline: offline.split('\n').includes(machine.id),
    source: machine.id === current ? dataSource : machine.usage ?? runtimeUsageDataSource(machine.transport, `machine:${machine.id}`),
  })), [machines, offline, current, dataSource])
  const all = useMemo(() => sources.length > 1 ? allMachinesDataSource(sources) : null, [sources])
  const machineOf = useCallback((id: string) => machines.find(machine => machine.id === id), [machines])
  if (!all) return <UsageDashboard dataSource={dataSource} onClose={onClose} inPage={inPage} />
  const machine = listed.find(item => item.id === chosen) ?? null
  const plans = machines.find(item => item.id === plansChosen) ?? machines.find(item => item.id === current) ?? machines[0]
  return <UsageDashboard dataSource={sources.find(item => item.id === machine?.id)?.source ?? all} onClose={onClose} inPage={inPage}
    transport={machine?.transport} machineOf={machineOf}
    plansOf={{ id: plans.id, label: plans.label, transport: plans.transport, shown: plans.id === machine?.id,
      dataSource: sources.find(item => item.id === plans.id)!.source,
      menu: <MachineMenu of="Plans" machines={listed} value={plans} onChange={setPlansChosen} /> }}
    machineMenu={<MachineMenu of="Usage" machines={listed} value={machine} onChange={setChosen} all={() => setChosen(null)} />} />
}
