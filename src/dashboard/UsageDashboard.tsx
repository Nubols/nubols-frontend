import { chatRowTitle, isGeneratedChatName } from '../lib/chatTitle'
import { sourcePresentation } from '../components/ui/model-icon-presentation'
import { planWindowLabel } from '../components/workspace/planUsage'
import type { RuntimeTransport } from '../runtime/transport'
import { fetchPlanLimits, runtimeTransport, type PlanLimits, type PlanWindow } from '../lib/api'
import { useRemembered } from '#nubols/hooks/useRemembered'
import { UsageMeter } from '#nubols/components/ui/usage-meter'
import { Skeleton } from '../components/ui/skeleton'
import { placeholderUsage } from '../lib/placeholders'
import { usageSnapshotCache, usageSnapshotKey, type ReadyUsageState } from './usageSnapshots'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { floatingSurfaceVariants } from '../components/ui/floating-variants'
import { cn } from '#nubols/lib/utils'
import { useModelColors, useModelName } from './modelPresentation'
import { useEdgeFade } from '#nubols/hooks/useEdgeFade'
import { Pagination } from '#nubols/components/ui/pagination'
import { motion, useReducedMotion } from 'framer-motion'
import { openExternalLink } from '../lib/externalLink'
import { apiUsage, byUsage, costSourceSummary, currentWindow, missingLimitsNote, planColor, planRows, usedPercentLabel, usageCost, type UsageSummary as PersonalUsageResponse, type UsageComparison as OrganizationUsageResponse, type UsageTotals, type MachineUsage, type UsageDataSource } from './usage'
import {
  Button,
  ContentContainer,
  IconButton,
  ModelCompanyIcon,
  ModelSourceIcon,
  PageHeader,
  Surface,
  Tabs,
  TabsList,
  TabsTrigger,
  TooltipProvider,
} from './components'
import { CircleAlert, RefreshCw, X } from 'lucide-react'
import { BsAnthropic, BsOpenai } from 'react-icons/bs'
import { SiX } from 'react-icons/si'
import { FcGoogle } from 'react-icons/fc'
import type { IconType } from 'react-icons'
import { listNames } from '#nubols/lib/askMachines'
import { usageSegments } from '#nubols/lib/usageSegments'

export interface UsageDashboardProps {
  dataSource: UsageDataSource
  comparisonLabel?: string
  comparisonDescription?: string
  onClose?: () => void
  /** Beside the title, to choose a machine. */
  machineMenu?: ReactNode
  /** Whose plan limits are asked; the machine in use by default. */
  transport?: RuntimeTransport
  /** How each machine of a shared summary is reached and shown. */
  machineOf?: (id: string) => UsageMachine | undefined
  /** With several machines: the one whose plans show, chosen apart from the rest of the page. */
  plansOf?: PlansMachine
}

export interface PlansMachine {
  id: string
  label: string
  transport: RuntimeTransport
  dataSource: UsageDataSource
  /** Beside "Plans", to choose another. */
  menu: ReactNode
  /** The page itself shows this machine. */
  shown: boolean
}

export interface UsageMachine { icon: ReactNode; transport: RuntimeTransport }


type UsageState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | ReadyUsageState

type UsageRange = 7 | 30 | 90
type UsageMetric = 'cost' | 'tokens'
type BreakdownMode = 'model' | 'day' | 'sessions'

const OpenCodeIcon: IconType = props => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
    <path
      d="M19.4004 21H5V3H19.4004V6.59961H8.59961V17.4004H15.7998V13.7998H12.2002V10.2002H19.4004V21Z"
      fill="currentColor"
    />
  </svg>
)


const isPlanWindows = (value: unknown): value is PlanWindow[] => Array.isArray(value)

function PlansHeading({ id, menu }: { id?: string; menu?: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-2">
    <h2 id={id} className="text-base font-semibold text-[var(--color-text-primary)]">Plans</h2>
    {menu}
  </div>
}

function PlansNote({ menu, children }: { menu: ReactNode; children: ReactNode }) {
  return <section aria-label="Plans"><PlansHeading menu={menu} /><p role="status" className="py-3 text-sm text-[var(--color-text-muted)]">{children}</p></section>
}

/** The plans of the machine chosen for them. Its usage is asked for unless the page already has it. */
function MachinePlans({ of, personal, machines }: { of: PlansMachine; personal: PersonalUsageResponse; machines?: MachineUsage[] }) {
  const { dataSource, transport, menu } = of
  const { rangeDays } = personal
  const given = of.shown ? personal : machines?.find(machine => machine.id === of.id)?.usage
  const key = usageSnapshotKey(dataSource.cacheKey, rangeDays)
  const [answer, setAnswer] = useState<{ key: string; usage?: PersonalUsageResponse } | null>(null)
  // Asked again with the page: Refresh brings a new `personal`.
  const asking = given ? null : personal
  useEffect(() => {
    if (!asking) return
    const controller = new AbortController()
    const { signal } = controller
    void dataSource.load(rangeDays, signal).then(
      next => { if (!signal.aborted) setAnswer({ key, usage: next.personal }) },
      () => { if (!signal.aborted) setAnswer({ key }) })
    return () => controller.abort()
  }, [asking, dataSource, rangeDays, key])
  const own = answer?.key === key ? answer : null
  const usage = given ?? own?.usage ?? usageSnapshotCache.get(key)?.personal
  if (!usage) return <PlansNote menu={menu}>{own ? `Can’t reach ${of.label}.` : 'Loading its plans…'}</PlansNote>
  return <PlansSection key={of.id} personal={usage} transport={transport} menu={menu} />
}

/** One row per subscription: what this runtime used of it, and its limits when the provider reports them. */
function PlansSection({ personal, transport, menu }: { personal: PersonalUsageResponse; transport: RuntimeTransport; menu?: ReactNode }) {
  const headingId = useId()
  // The summary has the limits as last reported; the providers are asked for
  // today's while those show.
  const [latest, setLatest] = useRemembered<PlanWindow[] | null, PlanWindow[]>(transport, 'plan-limits', null, isPlanWindows)
  const [limits, setLimits] = useState<PlanLimits | null | 'failed'>(null)
  useEffect(() => {
    let active = true
    void fetchPlanLimits(transport)
      .then(next => { if (active) { setLatest(next.windows); setLimits(next) } })
      .catch(() => { if (active) setLimits('failed') })
    return () => { active = false }
  }, [personal, transport, setLatest])
  const rows = planRows(personal, latest)
  if (rows.length === 0) return menu ? <PlansNote menu={menu}>No plans on this machine.</PlansNote> : null
  return (
    <section aria-labelledby={headingId}>
      <PlansHeading id={headingId} menu={menu} />
      <p className="mt-1 text-xs text-[var(--color-text-muted)]">Used through this machine. Limits cover everything on the account.</p>
      <ul className="mt-3 divide-y divide-[var(--color-border-subtle)]">
        {rows.map(row => {
          const { name, usage, groups } = row
          const note = groups.length === 0 && missingLimitsNote(row, limits)
          return <li key={name} className="py-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="flex flex-wrap items-center gap-x-3 font-medium text-[var(--color-text-primary)]">
                <span className="inline-flex items-center gap-2">
                  {name === 'ChatGPT' || name === 'Claude'
                    ? <ModelCompanyIcon provider={name === 'ChatGPT' ? 'openai' : 'claude'} model="" />
                    : <ModelSourceIcon provider={row.provider} model="" />}
                  {name}
                </span>
                {name === 'ChatGPT' && (
                  <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer"
                    onClick={event => openExternalLink(event, message => console.error(message))}
                    className="text-xs font-normal text-[var(--color-text-muted)] underline underline-offset-2">
                    Manage usage
                  </a>
                )}
              </h3>
              {usage && <p className="tabular-nums text-[var(--color-text-muted)]">
                {formatNumber(usage.requests)} {plural(usage.requests, 'request', 'requests')} · {' '}
                {usage.measuredRequests > 0 ? `${formatNumber(usage.totalTokens)} tokens` : 'Tokens not reported'}
                {Boolean(usage.pricedRequests) && ` · ${formatCurrencyMicrousd((usage.estimatedApiCost ?? 0) * 1_000_000)} at API prices`}
                {usage.measuredRequests > 0 && usage.missingUsageRequests > 0 && ` · ${formatNumber(usage.missingUsageRequests)} without usage`}
              </p>}
            </div>
            {note && <p className="mt-1.5 text-xs text-[var(--color-text-muted)]">{note}</p>}
            {groups.map(group => (
              <div key={group.name} className="mt-3">
                {group.name && <h4 className="mb-2 text-xs font-medium text-[var(--color-text-secondary)]">{group.name}</h4>}
                <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
                  {group.windows.map(window => <PlanWindowMeter key={window.id} plan={name} window={window} />)}
                </dl>
              </div>
            ))}
          </li>
        })}
      </ul>
    </section>
  )
}

function PlanWindowMeter({ plan, window }: { plan: string; window: PlanWindow }) {
  const label = planWindowLabel(window)
  // A weekday is not enough for a reset more than a week away.
  const [now] = useState(() => Date.now())
  const { usedPercent, started } = currentWindow(window, now)
  const far = window.resetsAt * 1000 - now > 6 * 86_400_000
  const resets = new Date(window.resetsAt * 1000).toLocaleString(undefined, far
    ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } : { weekday: 'short', hour: 'numeric', minute: '2-digit' })
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
        <dt className="text-[var(--color-text-secondary)]">{label}</dt>
        <dd className="tabular-nums text-[var(--color-text-muted)]">
          {typeof usedPercent === 'number' && <span className={usedPercent >= 90 ? 'text-[var(--color-status-danger)]' : undefined}>{usedPercentLabel(usedPercent)} used</span>}
          {typeof usedPercent === 'number' && ' · '}{started ? `Resets ${resets}` : 'Not started'}
        </dd>
      </div>
      {typeof usedPercent === 'number' && <dd className="mt-2">
        <UsageMeter percent={usedPercent} color={planColor(plan, window.group)} label={[plan, window.group, label].filter(Boolean).join(' ')} className="block w-full" />
      </dd>}
    </div>
  )
}

function MachineName({ icon, label }: { icon: ReactNode; label: string }) {
  return <span className="inline-flex min-w-0 items-center gap-2 text-sm font-medium text-[var(--color-text-secondary)]">
    <span aria-hidden="true" className="shrink-0 text-[var(--color-text-muted)] [&>svg]:size-[15px]">{icon}</span>
    <span className="truncate">{label}</span>
  </span>
}

/** What each machine adds to the totals above, and which ones are missing from them. */
function MachinesSection({ machines, machineOf }: { machines: MachineUsage[]; machineOf?: (id: string) => UsageMachine | undefined }) {
  const headingId = useId()
  return <section aria-labelledby={headingId}>
    <h2 id={headingId} className="text-base font-semibold text-[var(--color-text-primary)]">By machine</h2>
    <ul className="mt-3 divide-y divide-[var(--color-border-subtle)]">
      {machines.map(({ id, label, usage, error }) => <li key={id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm">
        <MachineName icon={machineOf?.(id)?.icon} label={label} />
        <p className="tabular-nums text-[var(--color-text-muted)]">{usage
          ? `${formatNumber(usage.sessions.length)} ${plural(usage.sessions.length, 'session', 'sessions')} · ${formatNumber(usage.totals.totalTokens)} tokens · ${formatCurrencyMicrousd(usageCost(usage.totals))}`
          : `Not included. ${error ?? 'It can’t be reached.'}`}</p>
      </li>)}
    </ul>
  </section>
}

/** What ran on API keys or local models rather than on a plan, one row per provider. */
function ApiSection({ personal, several }: { personal: PersonalUsageResponse; several: boolean }) {
  const headingId = useId()
  const rows = apiUsage(personal)
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="text-base font-semibold text-[var(--color-text-primary)]">API</h2>
      <p className="mt-1 text-xs text-[var(--color-text-muted)]">Used through {several ? 'these machines' : 'this machine'} outside your plans: API keys and local models.</p>
      {rows.length === 0 ? <p className="py-3 text-sm text-[var(--color-text-muted)]">No API requests in this period.</p> : (
        <ul className="mt-3 divide-y divide-[var(--color-border-subtle)]">
          {rows.map(row => (
            <li key={row.provider} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm">
              <h3 className="font-medium text-[var(--color-text-primary)]">{sourcePresentation(row.provider, row.model).label.replace(/ API$/, '')}</h3>
              <p className="tabular-nums text-[var(--color-text-muted)]">
                {formatNumber(row.requests)} {plural(row.requests, 'request', 'requests')} · {formatNumber(row.totalTokens)} tokens · {row.costMicrousd > 0 ? formatCurrencyMicrousd(row.costMicrousd) : 'No cost recorded'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function UsageDashboard({ dataSource, comparisonLabel = '', comparisonDescription = 'Usage across this group.', onClose, machineMenu, transport = runtimeTransport(), machineOf, plansOf }: UsageDashboardProps) {
  const cacheKey = dataSource.cacheKey
  const [rangeDays, setRangeDays] = useState<UsageRange>(30)
  const [metric, setMetric] = useState<UsageMetric>('tokens')
  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>('model')
  const [usage, setUsage] = useState<UsageState>(() => (
    usageSnapshotCache.get(usageSnapshotKey(cacheKey, 30))
      ?? { status: 'loading' }
  ))
  const [usageRevision, setUsageRevision] = useState(0)
  const [isRefreshing, setIsRefreshing] = useState(true)
  const [refreshTurns, setRefreshTurns] = useState(0)
  const requestSequence = useRef(0)
  const reduceMotion = useReducedMotion()

  const loadUsage = useCallback((signal?: AbortSignal) => {
    const requestId = ++requestSequence.current
    const snapshotKey = usageSnapshotKey(cacheKey, rangeDays)
    return dataSource.load(rangeDays, signal).then(({ personal, comparison: organization = null, machines }) => {
      if (!signal?.aborted && requestId === requestSequence.current) {
        const nextUsage: ReadyUsageState = { status: 'ready', personal, organization, machines }
        const previousUsage = usageSnapshotCache.get(snapshotKey)
        const changed = previousUsage !== undefined
          && JSON.stringify(previousUsage) !== JSON.stringify(nextUsage)
        usageSnapshotCache.set(snapshotKey, nextUsage)
        setUsage(nextUsage)
        if (changed) setUsageRevision(revision => revision + 1)
      }
    }).catch(error => {
      if (signal?.aborted || requestId !== requestSequence.current) return
      if (!usageSnapshotCache.has(snapshotKey)) {
        setUsage({
          status: 'error',
          message: error instanceof Error ? error.message : 'Could not load usage',
        })
      }
    }).finally(() => {
      if (!signal?.aborted && requestId === requestSequence.current) setIsRefreshing(false)
    })
  }, [dataSource, rangeDays, cacheKey])

  const [previousRequest, setPreviousRequest] = useState({ dataSource, rangeDays })
  if (previousRequest.dataSource !== dataSource || previousRequest.rangeDays !== rangeDays) {
    setPreviousRequest({ dataSource, rangeDays })
    setUsage(usageSnapshotCache.get(usageSnapshotKey(cacheKey, rangeDays)) ?? { status: 'loading' })
    setIsRefreshing(true)
  }

  useEffect(() => {
    const controller = new AbortController()
    void loadUsage(controller.signal)
    return () => controller.abort()
  }, [loadUsage])

  return (
    <ContentContainer asChild gutter="workspace" spacing="page" width="workspace">
      <main>
        <PageHeader
          title="Usage"
          aside={machineMenu}
          description="Track model activity across your sessions."
          action={(
            <div className="flex max-w-full flex-wrap items-center gap-3">
              <Tabs value={String(rangeDays)} onValueChange={value => setRangeDays(Number(value) as UsageRange)}>
                <TabsList aria-label="Usage period" variant="panel" size="compact">
                  {[7, 30, 90].map(days => (
                    <TabsTrigger key={days} value={String(days)} className="min-w-16 px-3">
                      {days} days
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <Button
                variant="primary"
                onClick={() => {
                  setRefreshTurns(turns => turns + 1)
                  setIsRefreshing(true)
                  void loadUsage()
                }}
                disabled={isRefreshing}
              >
                <RefreshCw
                  size={13}
                  style={{
                    transform: `rotate(${refreshTurns * 360}deg)`,
                    transition: 'transform 450ms cubic-bezier(0.4, 0, 0.2, 1)',
                  }}
                />
                Refresh
              </Button>
              {onClose && (
                <IconButton label="Back to Dashboard" variant="primary" onClick={onClose}>
                  <X size={16} />
                </IconButton>
              )}
            </div>
          )}
        />

        {usage.status === 'loading' && (
          <Skeleton label="Loading usage">
            <UsageOverview
              personal={placeholderUsage(rangeDays)}
              transport={transport}
              organization={null}
              comparisonLabel={comparisonLabel}
              comparisonDescription={comparisonDescription}
              metric={metric}
              onMetricChange={setMetric}
              breakdownMode={breakdownMode}
              onBreakdownModeChange={setBreakdownMode}
            />
          </Skeleton>
        )}
        {usage.status === 'error' && (
          <DashboardError message={usage.message} onRetry={() => void loadUsage()} />
        )}
        {usage.status === 'ready' && (
          <motion.div
            key={`${cacheKey}:${rangeDays}:${usageRevision}`}
            initial={reduceMotion ? false : { opacity: 0.72, filter: 'blur(2px)' }}
            animate={{ opacity: 1, filter: 'blur(0px)' }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <UsageOverview
              personal={usage.personal}
              organization={usage.organization}
              machines={usage.machines}
              machineOf={machineOf}
              plansOf={plansOf}
              transport={transport}
              comparisonLabel={comparisonLabel}
              comparisonDescription={comparisonDescription}
              metric={metric}
              onMetricChange={setMetric}
              breakdownMode={breakdownMode}
              onBreakdownModeChange={setBreakdownMode}
            />
          </motion.div>
        )}
      </main>
    </ContentContainer>
  )
}

function UsageOverview({
  personal,
  organization,
  machines,
  machineOf,
  plansOf,
  transport,
  comparisonLabel,
  comparisonDescription,
  metric,
  onMetricChange,
  breakdownMode,
  onBreakdownModeChange,
}: {
  personal: PersonalUsageResponse
  organization: OrganizationUsageResponse | null
  machines?: MachineUsage[]
  machineOf?: (id: string) => UsageMachine | undefined
  plansOf?: PlansMachine
  transport: RuntimeTransport
  comparisonLabel: string
  comparisonDescription: string
  metric: UsageMetric
  onMetricChange: (metric: UsageMetric) => void
  breakdownMode: BreakdownMode
  onBreakdownModeChange: (mode: BreakdownMode) => void
}) {
  const planCost = personal.totals.planCostMicrousd ?? 0
  const missing = (machines ?? []).filter(machine => !machine.usage).map(machine => machine.label)
  return (
    <TooltipProvider delayDuration={250}>
      <div className="space-y-10">
      <section className="grid gap-10 pt-5 lg:h-[400px] lg:grid-cols-[minmax(260px,0.72fr)_minmax(0,1.28fr)]">
        <div className="flex max-h-[430px] min-h-0 flex-col overflow-hidden lg:h-full lg:max-h-none">
          {/* As tall as the chart's title and switch, so both titles are on one line. */}
          <h2 className="flex h-[var(--control-height-sm)] shrink-0 items-center text-sm font-semibold text-[var(--color-text-secondary)]">
            {metric === 'tokens' ? 'Processed tokens' : planCost > 0 && personal.totals.estimatedCostMicrousd === 0 ? 'API value' : 'Estimated model cost'}
          </h2>
          <p className="mt-3 text-[clamp(2rem,3.4vw,3rem)] font-medium leading-none tracking-[-0.05em] text-[var(--color-text-primary)]">
            {metric === 'cost'
              ? `${formatCurrencyMicrousd(usageCost(personal.totals))}*`
              : formatCompactNumber(personal.totals.totalTokens)}
          </p>
          <p className="mt-3 text-xs text-[var(--color-text-muted)]">
            {metric === 'cost'
              ? planCost > 0
                ? `* ${formatCurrencyMicrousd(personal.totals.estimatedCostMicrousd)} API · ${formatCurrencyMicrousd(planCost)} covered by your plans, at API list prices.`
                : '* Provider-reported costs and list-price estimates; subscription charges excluded.'
              : `Across ${formatNumber(personal.sessions.length)} active ${plural(personal.sessions.length, 'session', 'sessions')}`}
          </p>
          {missing.length > 0 && <p role="status" className="mt-2 text-xs text-[var(--color-status-warning)]">{listNames(missing)} {missing.length === 1 ? 'isn’t' : 'aren’t'} included in these totals.</p>}
          <p className="mt-2 text-xs text-[var(--color-text-muted)]">Calendar days in {personal.timezone}.</p>
          {personal.completeness && (
            <p className="mt-2 text-xs text-[var(--color-text-muted)]">
              {formatNumber(personal.completeness.subscriptionRequests)} subscription requests · {formatNumber(personal.completeness.missingUsageRequests)} missing usage reports · {formatNumber(personal.completeness.unknownPricingRequests)} without pricing.
            </p>
          )}
          {personal.completeness && costSourceSummary(personal.completeness) && (
            <p className="mt-1 text-xs text-[var(--color-text-muted)]">Costs: {costSourceSummary(personal.completeness)}.</p>
          )}

          <ModelShares models={personal.models} totals={personal.totals} metric={metric} />
        </div>

        <DailyActivity
          timeline={personal.timeline}
          modelTimeline={personal.modelTimeline ?? []}
          models={personal.models}
          rangeDays={personal.rangeDays}
          metric={metric}
          onMetricChange={onMetricChange}
        />
      </section>

      <MetricStrip
        totals={personal.totals}
        timeline={personal.timeline}
      />

      {machines && <MachinesSection machines={machines} machineOf={machineOf} />}
      {plansOf
        ? <MachinePlans of={plansOf} personal={personal} machines={machines} />
        : <PlansSection personal={personal} transport={transport} />}
      <ApiSection personal={personal} several={Boolean(machines)} />

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-[var(--color-text-primary)]">Breakdown</h2>
          <Tabs value={breakdownMode} onValueChange={value => onBreakdownModeChange(value as BreakdownMode)}>
            <TabsList aria-label="Group usage by" variant="panel" size="compact">
              <TabsTrigger value="model" className="min-w-20 px-3">Model</TabsTrigger>
              <TabsTrigger value="day" className="min-w-20 px-3">Day</TabsTrigger>
              <TabsTrigger value="sessions" className="min-w-20 px-3">Sessions</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <BreakdownTable key={`${breakdownMode}:${personal.rangeDays}`} personal={personal} mode={breakdownMode} metric={metric} />
      </section>

      {organization && (
        <section>
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[var(--color-text-primary)]">{comparisonLabel}</h2>
            <p className="mt-1 text-xs text-[var(--color-text-muted)]">{comparisonDescription}</p>
          </div>
          <MemberTable
            members={organization.members}
            currentMembershipId={personal.subjectId ?? ''}
            metric={metric}
          />
        </section>
      )}
      </div>
    </TooltipProvider>
  )
}

function ModelShares({ models, totals, metric }: {
  models: PersonalUsageResponse['models']
  totals: UsageTotals
  metric: UsageMetric
}) {
  const total = metric === 'cost' ? usageCost(totals) : totals.totalTokens
  const colorOf = useModelColors(models)
  // Fades at the top or bottom while more of the list is past that edge.
  const fade = useEdgeFade<HTMLDivElement>('y')
  return (
    <div className="relative mt-8 min-h-0 flex-1 overflow-hidden">
      <div ref={fade} className="edge-fade-y h-full overflow-y-auto">
        <div className="space-y-6 pr-5">
        {models.length === 0 ? (
          <p className="text-xs text-[var(--color-text-subtle)]">Model distribution will appear after the first turn.</p>
        ) : byUsage(models, metric).map(model => {
          const value = metric === 'cost' ? usageCost(model) : model.totalTokens
          const percentage = total > 0 ? Math.min(100, (value / total) * 100) : 0
          const color = colorOf(model.provider, model.model)
          return (
            <div key={`${model.provider}:${model.model}`}>
              <div className="flex items-center justify-between gap-4 text-sm">
                <ModelCompanyLabel provider={model.provider} model={model.model} />
                <span className="flex shrink-0 items-center gap-2">
                  <span className="tabular-nums text-[var(--color-text-primary)]">
                    {metric === 'cost'
                      ? formatCurrencyMicrousd(value)
                      : formatCompactNumber(value)}
                  </span>
                  <ModelSourceIcon
                    provider={model.provider}
                    model={model.model}
                    className="text-[var(--color-text-muted)]"
                  />
                </span>
              </div>
              <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-[var(--color-surface-selected)]">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${percentage}%`, backgroundColor: color }}
                />
              </div>
              <p className="mt-1.5 text-ui-xs text-[var(--color-text-subtle)]">
                {percentage.toFixed(1)}% of {metric === 'cost' ? 'cost' : 'processed tokens'}
                {' · '}{formatCompactNumber(model.totalTokens)} tokens
              </p>
            </div>
          )
        })}
        </div>
      </div>
    </div>
  )
}

function providerPresentation(provider: string, model: string): {
  icon: IconType
  color?: string
  label: string
} {
  const providerIdentity = provider.trim().toLowerCase()
  const identity = `${provider} ${model}`.toLowerCase()
  if (
    providerIdentity.includes('opencode')
    || identity.includes('opencode-go/')
    || identity.includes('opencode go')
  ) {
    return { icon: OpenCodeIcon, color: 'var(--color-text-primary)', label: 'OpenCode' }
  }
  if (identity.includes('anthropic') || identity.includes('claude')) {
    return { icon: BsAnthropic, color: '#d97757', label: 'Anthropic' }
  }
  if (identity.includes('google') || identity.includes('gemini')) {
    return { icon: FcGoogle, label: 'Google' }
  }
  if (identity.includes('xai') || identity.includes('grok')) {
    return { icon: SiX, color: 'var(--color-text-primary)', label: 'xAI' }
  }
  if (providerIdentity.includes('codex')) {
    return { icon: BsOpenai, color: 'var(--color-text-primary)', label: 'Codex' }
  }
  return { icon: BsOpenai, color: 'var(--color-text-primary)', label: 'OpenAI' }
}

function ModelCompanyLabel({ provider, model }: { provider: string; model: string }) {
  const nameOf = useModelName()
  return (
    <span className="flex min-w-0 items-center gap-2.5 leading-none text-[var(--color-text-secondary)]">
      <ModelCompanyIcon provider={provider} model={model} />
      <span className="inline-flex min-h-4 items-center truncate leading-4">{nameOf(model)}</span>
    </span>
  )
}

function DailyActivity({ timeline, modelTimeline, models, rangeDays, metric, onMetricChange }: {
  timeline: PersonalUsageResponse['timeline']
  modelTimeline: PersonalUsageResponse['modelTimeline']
  models: PersonalUsageResponse['models']
  rangeDays: UsageRange
  metric: UsageMetric
  onMetricChange: (metric: UsageMetric) => void
}) {
  const gradientId = useId()
  const colorOf = useModelColors(models)
  const nameOf = useModelName()
  // The day being looked at: follows the mouse, a finger sliding sideways,
  // or the arrow keys, and stays after a finger lifts until a tap elsewhere.
  const [active, setActive] = useState<number | null>(null)
  const visible = useMemo(() => fillTimeline(timeline, rangeDays), [timeline, rangeDays])
  const valueFor = (day: PersonalUsageResponse['timeline'][number]) => (
    metric === 'cost' ? usageCost(day) : day.totalTokens
  )
  const perModelValues = modelTimeline.map(valueFor).filter(value => Number.isFinite(value) && value > 0)
  const maximum = Math.max(1, ...(perModelValues.length > 0 ? perModelValues : visible.map(valueFor)))
  const chartWidth = 1000
  const chartHeight = 252
  const chartLeft = 76
  const chartTop = 12
  const chartBottom = 244
  const series = useMemo(() => buildModelSeries({
    visible,
    modelTimeline,
    models,
    metric,
    chartWidth,
    chartLeft,
    chartTop,
    chartBottom,
    maximum,
    colorOf,
  }), [visible, modelTimeline, models, metric, maximum, colorOf])
  const labelDates = visible.length > 0
    ? [visible[0], visible[Math.floor((visible.length - 1) / 2)], visible.at(-1)!]
    : []
  const axisMarks = [
    { y: chartTop, value: maximum },
    { y: (chartTop + chartBottom) / 2, value: maximum / 2 },
    { y: chartBottom, value: 0 },
  ]

  return (
    <div className="flex min-w-0 flex-col lg:h-full">
      <div className="flex h-[var(--control-height-sm)] shrink-0 items-center justify-between gap-4">
        <h2 className="text-sm font-semibold text-[var(--color-text-secondary)]">
          {metric === 'cost' ? 'Daily cost' : 'Daily tokens'}
        </h2>
        <Tabs value={metric} onValueChange={value => onMetricChange(value as UsageMetric)}>
          <TabsList aria-label="Usage metric" variant="panel" size="compact">
            <TabsTrigger value="cost" className="min-w-16 px-3">Cost</TabsTrigger>
            <TabsTrigger value="tokens" className="min-w-16 px-3">Tokens</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <div className="relative mt-3 h-64 min-w-0 lg:h-auto lg:min-h-0 lg:flex-1">
        {timeline.length === 0 ? (
          <div className="flex h-full w-full items-center justify-center text-xs text-[var(--color-text-subtle)]">
            Usage will appear after the first model turn.
          </div>
        ) : (
          <>
            {/* As wide as the widest label, ending just before the chart; labels align at that edge. */}
            <div data-skeleton-skip="" className="pointer-events-none absolute inset-y-0 left-0 z-10 w-max text-ui-2xs tabular-nums text-[var(--color-text-subtle)]"
              style={{ minWidth: `calc(${(chartLeft / chartWidth) * 100}% - 8px)` }}>
              {axisMarks.map(({ y, value }) => (
                <span
                  key={y}
                  className="relative block h-0 text-right leading-4"
                  style={{
                    top: `${(y / chartHeight) * 100}%`,
                  }}
                >
                  <span className="inline-block -translate-y-1/2">{formatChartAxisValue(value, metric)}</span>
                </span>
              ))}
            </div>
            <svg
              className="h-full w-full overflow-visible"
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              preserveAspectRatio="none"
              role="img"
              aria-label={metric === 'cost' ? 'Daily estimated model cost' : 'Daily processed tokens'}
            >
            <defs>
              {series.map((item, index) => (
                <linearGradient key={item.key} id={`${gradientId}-${index}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={item.color} stopOpacity="0.18" />
                  <stop offset="72%" stopColor={item.color} stopOpacity="0.045" />
                  <stop offset="100%" stopColor={item.color} stopOpacity="0" />
                </linearGradient>
              ))}
            </defs>

            {axisMarks.map(({ y }) => (
              <g key={y}>
                <line
                  x1={chartLeft}
                  x2={chartWidth}
                  y1={y}
                  y2={y}
                  stroke="var(--color-border-subtle)"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}

            {series.map((item, seriesIndex) => (
              <g key={item.key}>
                <path d={item.areaPath} fill={`url(#${gradientId}-${seriesIndex})`} />
                <path
                  d={item.linePath}
                  fill="none"
                  stroke={item.color}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}
            </svg>
            <ChartScrubber
              count={visible.length}
              active={active}
              onActive={setActive}
              chartWidth={chartWidth}
              chartLeft={chartLeft}
              label={metric === 'cost' ? 'Daily cost by day' : 'Daily tokens by day'}
            />
            {active !== null && visible[active] && (
              <ChartReadout
                day={visible[active]}
                x={series[0]?.points[active]?.x ?? 0}
                chartWidth={chartWidth}
                chartHeight={chartHeight}
                entries={series
                  .map(item => ({ key: item.key, color: item.color, provider: item.provider, model: item.model, ...item.points[active] }))
                  .sort((first, second) => second.value - first.value)}
                metric={metric}
                nameOf={nameOf}
              />
            )}
          </>
        )}
      </div>
      {/* From where the lines start, not the numbers beside them. */}
      <div className="mt-2 grid grid-cols-3 text-ui-2xs uppercase tracking-[0.12em] text-[var(--color-text-subtle)]" style={{ paddingLeft: `${(chartLeft / chartWidth) * 100}%` }}>
        {labelDates.map((day, index) => (
          <span key={day.date} className={index === 1 ? 'text-center' : index === 2 ? 'text-right' : ''}>
            {formatChartDate(day.date)}
          </span>
        ))}
      </div>
    </div>
  )
}

function buildModelSeries({
  visible,
  modelTimeline,
  models,
  metric,
  chartWidth,
  chartLeft,
  chartTop,
  chartBottom,
  maximum,
  colorOf,
}: {
  visible: PersonalUsageResponse['timeline']
  modelTimeline: PersonalUsageResponse['modelTimeline']
  models: PersonalUsageResponse['models']
  metric: UsageMetric
  chartWidth: number
  chartLeft: number
  chartTop: number
  chartBottom: number
  maximum: number
  colorOf: (provider: string, model: string) => string
}) {
  const valueFor = (usage: UsageTotals) => (
    metric === 'cost' ? usageCost(usage) : usage.totalTokens
  )
  const modelIdentities = new Map<string, { provider: string; model: string }>()
  for (const model of models) {
    modelIdentities.set(modelSeriesKey(model.provider, model.model), {
      provider: model.provider,
      model: model.model,
    })
  }
  for (const day of modelTimeline) {
    const key = modelSeriesKey(day.provider, day.model)
    if (!modelIdentities.has(key)) {
      modelIdentities.set(key, { provider: day.provider, model: day.model })
    }
  }
  const selectedModels = [...modelIdentities.values()]
  const hasPerModelData = modelTimeline.length > 0
  const selectedMetricTotal = models.reduce((total, model) => total + valueFor(model), 0)

  const sources = selectedModels.map(model => {
    const byDate = new Map(
      modelTimeline
        .filter(day => modelSeriesKey(day.provider, day.model) === modelSeriesKey(model.provider, model.model))
        .map(day => [day.date, day]),
    )
    const modelShare = selectedMetricTotal > 0
      ? valueFor(models.find(item => (
          modelSeriesKey(item.provider, item.model) === modelSeriesKey(model.provider, model.model)
        )) ?? EMPTY_USAGE_TOTALS) / selectedMetricTotal
      : 0

    return {
      key: modelSeriesKey(model.provider, model.model),
      provider: model.provider,
      model: model.model,
      color: colorOf(model.provider, model.model),
      // Older cached control-plane responses did not include modelTimeline.
      // Preserve model identity in that compatibility window instead of
      // collapsing every model into a misleading "All models" series.
      values: visible.map(day => hasPerModelData
        ? valueFor(byDate.get(day.date) ?? EMPTY_USAGE_TOTALS)
        : valueFor(day) * modelShare),
    }
  })

  return sources.map(source => {
    const points = visible.map((day, index) => {
      const value = source.values[index] ?? 0
      return {
        x: visible.length <= 1
          ? (chartLeft + chartWidth) / 2
          : chartLeft + (index / (visible.length - 1)) * (chartWidth - chartLeft),
        y: chartBottom - (value / maximum) * (chartBottom - chartTop),
        day,
        value,
      }
    })
    const segments = usageSegments(points)
    return {
      ...source,
      points,
      linePath: segments.map(smoothLinePath).join(' '),
      areaPath: segments
        .map(segment => `${smoothLinePath(segment)} L ${segment.at(-1)!.x} ${chartBottom} L ${segment[0].x} ${chartBottom} Z`)
        .join(' '),
    }
  })
}

function modelSeriesKey(provider: string, model: string): string {
  return `${provider.trim().toLowerCase()}:${model.trim().toLowerCase()}`
}

const EMPTY_USAGE_TOTALS: UsageTotals = {
  modelTurns: 0,
  inputTokens: 0,
  outputTokens: 0,
  cachedTokens: 0,
  reasoningTokens: 0,
  totalTokens: 0,
  estimatedCostMicrousd: 0,
  cacheSavingsMicrousd: 0,
}

function smoothLinePath(points: Array<{ x: number; y: number }>) {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`

  return points.slice(1).reduce((path, point, index) => {
    const previous = points[index]
    const controlX = (previous.x + point.x) / 2
    return `${path} C ${controlX} ${previous.y}, ${controlX} ${point.y}, ${point.x} ${point.y}`
  }, `M ${points[0].x} ${points[0].y}`)
}

function formatChartDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
}

function formatChartAxisValue(value: number, metric: UsageMetric): string {
  return metric === 'cost'
    ? formatCurrencyMicrousd(value)
    : formatCompactNumber(Math.round(value))
}

function MetricStrip({
  totals,
  timeline,
}: {
  totals: UsageTotals
  timeline: PersonalUsageResponse['timeline']
}) {
  const activeDays = Math.max(1, timeline.filter(day => day.modelTurns > 0).length)
  const inputTokens = finiteMetric(totals.inputTokens)
  const cachedTokens = finiteMetric(totals.cachedTokens)
  const outputTokens = finiteMetric(totals.outputTokens)
  const totalTokens = finiteMetric(totals.totalTokens)
  const reasoningTokens = finiteMetric(totals.reasoningTokens)
  const estimatedCostMicrousd = finiteMetric(totals.estimatedCostMicrousd)
  const cacheSavingsMicrousd = finiteMetric(totals.cacheSavingsMicrousd)
  const uncachedInput = Math.max(0, inputTokens - cachedTokens)
  const cachedShare = percentage(cachedTokens, inputTokens)
  const uncachedShare = percentage(uncachedInput, totals.inputTokens)
  const savingsRatio = estimatedCostMicrousd > 0
    ? cacheSavingsMicrousd / estimatedCostMicrousd
    : 0
  const metrics = [
    ['Processed tokens', formatCompactNumber(totalTokens), `${formatCompactNumber(Math.round(totalTokens / activeDays))} per active day`],
    ['Cached input', formatCompactNumber(cachedTokens), `${cachedShare.toFixed(1)}% of observed input`],
    ['Uncached input', formatCompactNumber(uncachedInput), `${uncachedShare.toFixed(1)}% of observed input`],
    ['Output', formatCompactNumber(outputTokens), `includes ${formatCompactNumber(reasoningTokens)} reasoning`],
    ['Cache savings', formatCurrencyMicrousd(cacheSavingsMicrousd), `${savingsRatio.toFixed(1)}x the recorded model cost`],
  ]
  return (
    <Surface bordered density="none" radius="surface" variant="panel" className="grid overflow-hidden sm:grid-cols-2 lg:grid-cols-5">
      {metrics.map(([label, value, detail], index) => (
        <div key={label} className={`min-w-0 px-5 py-4 ${index > 0 ? 'border-t border-[var(--color-border-subtle)] sm:border-l lg:border-t-0' : ''}`}>
          <p className="text-ui-md text-[var(--color-text-muted)]">{label}</p>
          <p className="mt-1.5 text-xl font-medium tabular-nums tracking-[-0.025em] text-[var(--color-text-primary)]">{value}</p>
          <p className="mt-1 text-xs text-[var(--color-text-subtle)]">{detail}</p>
        </div>
      ))}
    </Surface>
  )
}

const BREAKDOWN_PAGE_SIZE = 10

function BreakdownTable({ personal, mode, metric }: {
  personal: PersonalUsageResponse
  mode: BreakdownMode
  metric: UsageMetric
}) {
  const rows = mode === 'model'
    ? byUsage(personal.models, metric).map(model => ({
        id: `${model.provider}:${model.model}`,
        label: model.model,
        detail: model.provider,
        ...model,
      }))
    : mode === 'day'
      ? personal.timeline.filter(day => day.modelTurns > 0 || day.totalTokens > 0 || usageCost(day) > 0).slice().reverse().map(day => ({
          id: day.date,
          label: formatDay(day.date),
          detail: '',
          ...day,
        }))
      : personal.sessions.map(session => ({
          id: session.sessionId,
          label: chatRowTitle({ name: session.chatName ?? session.sessionId, display_name: isGeneratedChatName(session.displayName) ? null : session.displayName || null }),
          detail: session.machine ?? '',
          ...session,
        }))

  // Ten rows a page; the day list over 90 days runs long.
  const [page, setPage] = useState(1)
  const pages = Math.max(1, Math.ceil(rows.length / BREAKDOWN_PAGE_SIZE))
  const current = Math.min(page, pages)
  const shown = rows.slice((current - 1) * BREAKDOWN_PAGE_SIZE, current * BREAKDOWN_PAGE_SIZE)

  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-5 py-2.5 text-xs text-[var(--color-text-muted)]">
        <span>{mode === 'model' ? 'Model' : mode === 'day' ? 'Day' : 'Session'}</span>
        <span>Turns</span>
        <span className="min-w-24 text-right">{metric === 'cost' ? 'Cost' : 'Tokens'}</span>
      </div>
      {rows.length === 0 ? <EmptyRow label="No model turns have been recorded yet." /> : shown.map(row => (
        <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-5 border-t border-[var(--color-border-subtle)] py-3.5 text-sm">
          <div className="min-w-0">
            {mode === 'model' ? (
              <ModelCompanyLabel provider={row.detail} model={row.label} />
            ) : (
              <p className="truncate font-medium text-[var(--color-text-secondary)]">{row.label}{row.detail && <span className="font-normal text-[var(--color-text-muted)]"> · {row.detail}</span>}</p>
            )}
          </div>
          <span className="tabular-nums text-[var(--color-text-muted)]">{formatNumber(row.modelTurns)}</span>
          <span className="flex min-w-24 items-center justify-end gap-2 text-right tabular-nums text-[var(--color-text-secondary)]">
            <span>{metric === 'cost' ? formatCurrencyMicrousd(usageCost(row)) : formatNumber(row.totalTokens)}</span>
            {mode === 'model' && (
              <ModelSourceIcon
                provider={row.detail}
                model={row.label}
                className="text-[var(--color-text-muted)]"
              />
            )}
          </span>
        </div>
      ))}
      {pages > 1 && <Pagination id="usage-breakdown-pagination" label="Breakdown pages" page={current} pages={pages} onPage={setPage} />}
    </div>
  )
}

function MemberTable({
  members,
  currentMembershipId,
  metric,
}: {
  members: OrganizationUsageResponse['members']
  currentMembershipId: string
  metric: UsageMetric
}) {
  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-5 py-2.5 text-xs text-[var(--color-text-muted)]">
        <span>Member</span><span>Turns</span><span className="min-w-24 text-right">{metric === 'cost' ? 'Cost' : 'Tokens'}</span>
      </div>
      {members.length === 0 ? <EmptyRow label="No organization usage has been recorded yet." /> : members.map(member => (
        <div key={member.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-5 border-t border-[var(--color-border-subtle)] py-3.5 text-sm">
          <div className="min-w-0">
            <p className="truncate font-medium text-[var(--color-text-secondary)]">
              {member.name || (member.id === currentMembershipId ? 'You' : 'Unknown member')}
              {member.name && member.id === currentMembershipId ? ' (You)' : ''}
            </p>
          </div>
          <span className="tabular-nums text-[var(--color-text-muted)]">{formatNumber(member.modelTurns)}</span>
          <span className="min-w-24 text-right tabular-nums text-[var(--color-text-secondary)]">
            {metric === 'cost' ? formatCurrencyMicrousd(usageCost(member)) : formatNumber(member.totalTokens)}
          </span>
        </div>
      ))}
    </div>
  )
}

function EmptyRow({ label }: { label: string }) {
  return <div className="border-t border-[var(--color-border-subtle)] py-8 text-center text-xs text-[var(--color-text-subtle)]">{label}</div>
}


function DashboardError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Surface bordered density="comfortable" radius="surface" variant="recessed" className="flex min-h-56 items-center justify-center text-center">
      <div className="max-w-md">
        <CircleAlert size={20} className="mx-auto text-[var(--color-status-danger)]" />
        <h2 className="mt-4 text-base font-medium text-[var(--color-text-primary)]">Usage could not be loaded.</h2>
        <p className="mt-2 text-xs leading-5 text-[var(--color-text-muted)]">{message}</p>
        <Button variant="primary" radius="marketing-pill" className="mt-5" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </Surface>
  )
}


function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(finiteMetric(value))
}

function formatCompactNumber(value: number): string {
  const normalized = finiteMetric(value)
  return new Intl.NumberFormat('en-US', {
    notation: normalized >= 10_000 ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  }).format(normalized)
}

function formatCurrencyMicrousd(value: number): string {
  const normalized = finiteMetric(value)
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: normalized > 0 && normalized < 10_000 ? 4 : 2,
  }).format(normalized / 1_000_000)
}

function formatDay(date: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`))
}

function plural(count: number, singular: string, pluralValue: string): string {
  return count === 1 ? singular : pluralValue
}

function percentage(value: number, total: number): number {
  const normalizedValue = finiteMetric(value)
  const normalizedTotal = finiteMetric(total)
  return normalizedTotal > 0 ? Math.min(100, (normalizedValue / normalizedTotal) * 100) : 0
}

function finiteMetric(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

function fillTimeline(
  timeline: PersonalUsageResponse['timeline'],
  rangeDays: UsageRange,
): PersonalUsageResponse['timeline'] {
  const byDate = new Map(timeline.map(day => [day.date, day]))
  const result: PersonalUsageResponse['timeline'] = []
  // A complete host timeline already defines its reporting calendar. Do not
  // shift local-runtime days to the browser's current UTC date.
  const lastDate = timeline.length === rangeDays ? [...byDate.keys()].sort().at(-1) : undefined
  const today = lastDate ? new Date(`${lastDate}T00:00:00Z`) : new Date()
  today.setUTCHours(0, 0, 0, 0)
  for (let offset = rangeDays - 1; offset >= 0; offset -= 1) {
    const date = new Date(today)
    date.setUTCDate(today.getUTCDate() - offset)
    const key = date.toISOString().slice(0, 10)
    result.push(byDate.get(key) ?? {
      date: key,
      modelTurns: 0,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
      reasoningTokens: 0,
      totalTokens: 0,
      estimatedCostMicrousd: 0,
      cacheSavingsMicrousd: 0,
    })
  }
  return result
}

/**
 * The chart's touch and pointer surface. Anywhere across it picks the nearest
 * day: the mouse by hovering, a finger by pressing and sliding sideways (an
 * up or down swipe still scrolls the page), the keyboard with the arrows.
 * A finger's day stays after it lifts, until a tap elsewhere.
 */
function ChartScrubber({ count, active, onActive, chartWidth, chartLeft, label }: {
  count: number
  active: number | null
  onActive: (index: number | null) => void
  chartWidth: number
  chartLeft: number
  label: string
}) {
  const surface = useRef<HTMLDivElement>(null)
  // A touch day stays after the finger lifts; a tap anywhere else clears it.
  useEffect(() => {
    if (active === null) return
    const away = (event: PointerEvent) => {
      if (!surface.current?.contains(event.target as Node)) onActive(null)
    }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [active, onActive])
  const indexAt = (element: HTMLElement, clientX: number) => {
    const rect = element.getBoundingClientRect()
    const x = ((clientX - rect.left) / rect.width) * chartWidth
    const fraction = (x - chartLeft) / (chartWidth - chartLeft)
    return Math.min(count - 1, Math.max(0, Math.round(fraction * (count - 1))))
  }
  return (
    <div
      ref={surface}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, count - 1)}
      aria-valuenow={active ?? undefined}
      className="absolute inset-0 z-20 cursor-crosshair touch-pan-y rounded-md outline-none focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color)]"
      onPointerDown={event => onActive(indexAt(event.currentTarget, event.clientX))}
      onPointerMove={event => {
        if (event.pointerType === 'mouse' || event.buttons) onActive(indexAt(event.currentTarget, event.clientX))
      }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') onActive(null) }}
      onBlur={() => onActive(null)}
      onKeyDown={event => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
        if (step) onActive(Math.min(count - 1, Math.max(0, (active ?? (step > 0 ? -1 : count)) + step)))
        else if (event.key === 'Home') onActive(0)
        else if (event.key === 'End') onActive(count - 1)
        else if (event.key === 'Escape') onActive(null)
        else return
        event.preventDefault()
      }}
    />
  )
}

/** The looked-at day: a guide line, a dot on each model's line, and their values. */
function ChartReadout({ day, x, chartWidth, chartHeight, entries, metric, nameOf }: {
  day: PersonalUsageResponse['timeline'][number]
  x: number
  chartWidth: number
  chartHeight: number
  entries: Array<{ key: string; color: string; provider: string; model: string; x: number; y: number; value: number }>
  metric: UsageMetric
  nameOf: (model: string) => string
}) {
  const left = (x / chartWidth) * 100
  // Models with nothing that day stay out of the readout and off the line.
  const shown = entries.filter(entry => entry.value > 0)
  const top = Math.min(chartHeight * 0.4, ...shown.map(entry => entry.y))
  // The readout stays inside the chart: centred on the day, pushed in near an edge.
  const box = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState(0)
  useLayoutEffect(() => {
    const readout = box.current
    const frame = readout?.parentElement
    if (!readout || !frame) return
    const width = frame.clientWidth
    const half = readout.offsetWidth / 2
    const at = (left / 100) * width
    setOffset(Math.min(width - half, Math.max(half, at)) - at)
  }, [left, shown.length, metric])
  const format = (value: number) => metric === 'cost' ? formatCurrencyMicrousd(value) : `${formatNumber(value)} tokens`
  const total = shown.reduce((sum, entry) => sum + entry.value, 0)
  return (
    <div className="pointer-events-none absolute inset-0 z-30">
      <span className="absolute bottom-0 top-0 w-px -translate-x-1/2 bg-[var(--color-border-strong)]" style={{ left: `${left}%` }} />
      {shown.map(entry => (
        <span
          key={entry.key}
          className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_0_2px_var(--color-surface-page)]"
          style={{ left: `${left}%`, top: `${(entry.y / chartHeight) * 100}%`, backgroundColor: entry.color }}
        />
      ))}
      <div
        ref={box}
        role="status"
        className={cn(floatingSurfaceVariants({ kind: 'tooltip' }), 'absolute w-max max-w-full')}
        style={{ left: `calc(${left}% + ${offset}px)`, top: `${(top / chartHeight) * 100}%`, transform: 'translate(-50%, calc(-100% - 0.875rem))' }}
      >
        <span className="block text-[var(--color-text-muted)]">{formatChartDate(day.date)}</span>
        {shown.length === 0 && <span className="mt-1 block text-[var(--color-text-primary)]">No usage</span>}
        {shown.map(entry => (
          <span key={entry.key} className="mt-1 flex items-center gap-1.5 whitespace-nowrap">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: entry.color }} />
            <span className="min-w-0 truncate font-medium text-[var(--color-text-primary)]">
              {providerPresentation(entry.provider, entry.model).label} · {nameOf(entry.model)}
            </span>
            <span className="ml-auto pl-3 tabular-nums text-[var(--color-text-muted)]">{format(entry.value)}</span>
          </span>
        ))}
        {shown.length > 1 && (
          <span className="mt-1 flex whitespace-nowrap border-t border-[var(--color-border-subtle)] pt-1">
            <span className="font-medium text-[var(--color-text-primary)]">Total</span>
            <span className="ml-auto pl-3 tabular-nums text-[var(--color-text-muted)]">{format(total)}</span>
          </span>
        )}
      </div>
    </div>
  )
}
