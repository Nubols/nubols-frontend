import { useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { BarChart3, BookOpen } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { ContentContainer, PageHeader } from './components'
import { WorkspaceCard } from '../components/ui/workspace-card'
import { Badge } from '../components/ui/badge'
import { UsageDashboard } from './UsageDashboard'
import { UsageRequestContext } from './dashboardRequest'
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
  useEffect(() => { onBackgroundChange?.(view === 'overview') }, [onBackgroundChange, view])
  const cards = [
    { id: 'usage', title: 'Usage', description: 'Tokens, model activity, and estimated costs.', icon: <BarChart3 size={15} />, onSelect: () => setView('usage') },
    { id: 'documentation', title: 'Documentation', description: 'Open product, runtime, API, and administration documentation.', icon: <BookOpen size={15} />, onSelect: () => {
      setError('')
      void openExternalUrl(documentationUrl).catch(() => setError('Could not open documentation. Please open the link below.'))
    } },
    ...additionalCards,
  ]
  return <div data-workspace-surface={view === 'overview' ? 'shader' : 'page'} className={`relative h-full min-w-0 flex-1 overflow-hidden ${view === 'overview' ? 'bg-transparent' : 'bg-[var(--color-surface-page)]'}`} style={{ '--caption-scroll-inset': 'var(--desktop-titlebar-height,0px)' } as CSSProperties}>
    <div className="caption-scroll-viewport h-full overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">
      {view === 'usage' ? <UsageDashboard dataSource={dataSource} onClose={() => setView('overview')} /> : <ContentContainer asChild gutter="workspace" spacing="page" width="workspace">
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
  </div>
}
