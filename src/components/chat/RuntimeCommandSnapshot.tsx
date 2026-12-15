import { useMemo, useState } from 'react'
import { cn } from '#nubols/lib/utils'
import { floatingSurfaceVariants } from '../ui/floating-variants'
import { niceMax, usageBuckets, type UsageBucket } from '#nubols/lib/usageBuckets'

interface Props { data: Record<string, unknown> }

const n = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : 0

export function ConfigurationSnapshot({ data }: Props) {
  const flags = [
    ['auto_compact', 'Auto compact', 'auto_compact_tokens'],
    ['hooks', 'Hooks'],
    ['token_budget_enabled', 'Token budget', 'token_budget_tokens'],
    ['scroll_chat_on_turn_end', 'Scroll chat on turn end'],
    ['conversation_screen', 'Full conversation screen'],
    ['hide_thinking', 'Hide thinking'],
    ['subagents', 'Subagents'],
  ]
  const named = [
    ['reasoning_effort', 'Default effort'],
    ['security_mode', 'Default security'],
  ].filter(([key]) => typeof data[key] === 'string' && data[key])
  return <dl className="space-y-1 px-3 pb-3 text-[var(--color-text-secondary)]">
    {flags.map(([key, label, amount]) => <div key={key} className="flex justify-between gap-4">
      <dt>{label}</dt><dd>{data[key] ? 'Enabled' : 'Disabled'}
        {data[key] && amount ? ` · ${n(data[amount]).toLocaleString()} tokens` : ''}</dd>
    </div>)}
    {named.map(([key, label]) => <div key={key} className="flex justify-between gap-4">
      <dt>{label}</dt><dd className="capitalize">{String(data[key])}</dd>
    </div>)}
  </dl>
}

type UsageMetric = 'tokens' | 'cost'

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

export function UsageSnapshot({ data }: Props) {
  const daily = useMemo(() => Array.isArray(data.daily) ? data.daily as Record<string, unknown>[] : [], [data.daily])
  const currency = String(data.currency ?? 'USD')
  const sum = (key: string) => daily.reduce((total, day) => total + n(day[key]), 0)
  const planCost = sum('plan_api_cost')
  const apiCost = sum('estimated_api_cost')
  // Plan requests priced at API list rates count as estimated cost too.
  const priced = sum('priced_requests') + sum('plan_priced_requests') > 0
  const [metric, setMetric] = useState<UsageMetric>(data.costs === true && priced ? 'cost' : 'tokens')
  const [showTable, setShowTable] = useState(false)
  const [hovered, setHovered] = useState<number | null>(null)
  const buckets = useMemo(() => usageBuckets(daily), [daily])
  // Columns share the full width; fewer, wider columns get a wider gap.
  const columnGap = buckets.length <= 16 ? 'gap-1.5' : buckets.length <= 40 ? 'gap-[3px]' : 'gap-[2px]'
  const money = (amount: number, compactValue = false) => new Intl.NumberFormat('en-US', {
    style: 'currency', currency, ...(compactValue ? { notation: 'compact' as const, maximumFractionDigits: 1 } : { maximumFractionDigits: amount < 10 ? 2 : 0 }),
  }).format(amount)
  const bucketCost = (bucket: UsageBucket) => bucket.cost + bucket.planCost
  const costText = (bucket: UsageBucket, unknown: string) => bucket.pricedRequests + bucket.planPriced > 0 ? money(bucketCost(bucket)) : bucket.requests > 0 ? unknown : money(0)
  const value = (bucket: UsageBucket) => metric === 'cost' ? bucketCost(bucket) : bucket.tokens
  const format = (amount: number, axis = false) => metric === 'cost' ? money(amount, axis) : axis ? compact.format(amount) : amount.toLocaleString()
  const peakIndex = buckets.reduce((best, bucket, index) => value(bucket) > value(buckets[best] ?? bucket) ? index : best, 0)
  const top = niceMax(Math.max(0, ...buckets.map(value)))
  const tokens = sum('tokens')
  const input = sum('input')
  const cachedShare = input > 0 ? Math.round(sum('cached') / input * 100) : 0
  const unknownUsage = sum('missing_usage_requests')
  const unknownPricing = sum('unknown_pricing_requests')
  const subscription = sum('subscription_requests')
  const tickEvery = Math.max(1, Math.ceil(buckets.length / 6))
  const shownTick = (index: number) => index === buckets.length - 1 || (index % tickEvery === 0 && buckets.length - 1 - index >= tickEvery / 2)
  const focus = hovered === null ? null : buckets[hovered]

  return <div className="space-y-4 px-3 pb-3 text-[var(--color-text-secondary)]">
    <p className="text-[var(--color-text-muted)]">Last {n(data.days)} days · all sessions</p>
    {/* In the card's header row, at its top-right edge. */}
    <div className="absolute right-2 top-1.5 flex items-center gap-1">
        <div role="radiogroup" aria-label="Chart metric" className="flex rounded-[var(--radius-control)] bg-[var(--color-surface-segment)] p-0.5">
          {(['tokens', 'cost'] as const).map(option => <button
            key={option} type="button" role="radio" aria-checked={metric === option}
            disabled={option === 'cost' && !priced}
            title={option === 'cost' && !priced ? 'No priced requests in this period' : undefined}
            onClick={() => setMetric(option)}
            className={cn('rounded-[calc(var(--radius-control)-2px)] px-2 py-0.5 text-ui-xs transition-colors disabled:opacity-40',
              metric === option ? 'bg-[var(--color-surface-segment-selected)] text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]')}
          >{option === 'tokens' ? 'Tokens' : 'Cost'}</button>)}
        </div>
        <button type="button" aria-pressed={showTable} onClick={() => setShowTable(current => !current)}
          className={cn('rounded-[var(--radius-control)] px-2 py-1 text-ui-xs transition-colors hover:bg-[var(--color-surface-menu-hover)] hover:text-[var(--color-text-primary)]',
            showTable ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-muted)]')}>Table</button>
    </div>

    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
      <UsageStat label="Tokens" value={compact.format(tokens)} detail={`${compact.format(input)} in · ${compact.format(sum('output'))} out`} />
      <UsageStat label={apiCost === 0 && planCost > 0 ? 'API value' : 'Estimated cost'} value={priced ? money(apiCost + planCost) : 'Unknown'}
        detail={!priced ? 'No priced requests'
          : planCost > 0 && apiCost > 0 ? `${money(apiCost)} API · ${money(planCost)} covered by plan`
          : planCost > 0 ? 'Covered by your plan'
          : `${sum('priced_requests').toLocaleString()} priced requests`} />
      <UsageStat label="Requests" value={sum('requests').toLocaleString()} detail={subscription > 0 ? `${subscription.toLocaleString()} on a subscription` : 'All API-billed'} />
      <UsageStat label="Cached input" value={`${cachedShare}%`} detail={`${compact.format(sum('cached'))} tokens`} />
    </dl>

    {showTable ? <div className="max-h-64 overflow-auto">
      <table className="w-full text-left tabular-nums">
        <thead className="sticky top-0 bg-[var(--color-surface-panel)] text-[var(--color-text-subtle)]">
          <tr><th className="py-1 font-normal">Period</th><th className="py-1 text-right font-normal">Tokens</th><th className="py-1 text-right font-normal">Cost</th><th className="py-1 text-right font-normal">Requests</th></tr>
        </thead>
        <tbody>{buckets.map(bucket => <tr key={bucket.key} className="border-t border-[var(--color-border-subtle)]">
          <td className="py-1 text-[var(--color-text-muted)]">{bucket.label}</td>
          <td className="py-1 text-right">{bucket.tokens.toLocaleString()}{bucket.unknownUsage > 0 ? '*' : ''}</td>
          <td className="py-1 text-right">{costText(bucket, 'Unknown')}</td>
          <td className="py-1 text-right">{bucket.requests.toLocaleString()}</td>
        </tr>)}</tbody>
      </table>
    </div> : <div className="relative" onPointerLeave={() => setHovered(null)}>
      <div role="img" aria-label={`${metric === 'cost' ? 'Estimated cost' : 'Tokens'} per ${buckets.length > 45 ? 'period' : 'day'}; peak ${format(value(buckets[peakIndex] ?? buckets[0] ?? { tokens: 0, cost: 0 } as UsageBucket))} on ${buckets[peakIndex]?.label ?? ''}`}
        className="relative ml-11 h-36 pt-5">
        {[1, 0.5, 0].map(fraction => <div key={fraction} aria-hidden="true" className="absolute inset-x-0 border-t border-[var(--color-border-subtle)]" style={{ bottom: `calc(${fraction} * (100% - 1.25rem))` }}>
          <span className="absolute -left-11 w-9 -translate-y-1/2 text-right text-ui-2xs tabular-nums text-[var(--color-text-subtle)]">{format(top * fraction, true)}</span>
        </div>)}
        <div className={cn('relative flex h-full items-end', columnGap)}>
          {buckets.map((bucket, index) => {
            const share = Math.min(1, value(bucket) / top)
            return <div key={bucket.key} tabIndex={0} aria-label={`${bucket.label}: ${format(value(bucket))}`}
              onPointerEnter={() => setHovered(index)} onFocus={() => setHovered(index)} onBlur={() => setHovered(null)}
              className="group/usage relative flex h-full min-w-0 flex-1 cursor-default items-end justify-center outline-none">
              <div aria-hidden="true" className={cn('absolute inset-x-0 bottom-0 top-0 rounded-t-[4px] transition-colors', hovered === index && 'usage-column-track-active')} />
              {value(bucket) > 0 && <div aria-hidden="true" className={cn('usage-column relative w-full rounded-t-[4px] transition-[height,opacity] duration-300', hovered !== null && hovered !== index && 'opacity-55')}
                style={{ height: `max(2px, ${share * 100}%)` }} />}
              {index === peakIndex && value(bucket) > 0 && hovered === null && <span aria-hidden="true" className="absolute left-1/2 -translate-x-1/2 -translate-y-full whitespace-nowrap pb-1 text-ui-2xs tabular-nums text-[var(--color-text-muted)]" style={{ bottom: `${share * 100}%` }}>{format(value(bucket), true)}</span>}
            </div>
          })}
        </div>
        {focus && hovered !== null && <div role="status" className={cn(floatingSurfaceVariants({ kind: 'tooltip' }), 'pointer-events-none absolute top-0 z-10 w-max max-w-72 space-y-0.5 tabular-nums')}
          style={hovered / Math.max(1, buckets.length - 1) > 0.5
            ? { right: `calc(${(1 - hovered / buckets.length) * 100}% + 8px)` }
            : { left: `calc(${(hovered + 1) / buckets.length * 100}% + 8px)` }}>
          <div className="font-medium text-[var(--color-text-primary)]">{focus.label}</div>
          <div>{focus.tokens.toLocaleString()} tokens{focus.unknownUsage > 0 ? '*' : ''}</div>
          {focus.tokens > 0 && <div className="text-[var(--color-text-muted)]">{compact.format(focus.input)} in · {compact.format(focus.output)} out · {compact.format(focus.cached)} cached</div>}
          <div>{costText(focus, 'Cost unknown')}{focus.planCost > 0 ? ' at API prices' : ''}</div>
          {focus.planCost > 0 && <div className="text-[var(--color-text-muted)]">{focus.cost > 0 ? `${money(focus.planCost)} covered by plan` : 'Covered by your plan'}</div>}
          <div className="text-[var(--color-text-muted)]">{focus.requests.toLocaleString()} requests</div>
        </div>}
      </div>
      <div aria-hidden="true" className={cn('ml-11 mt-1.5 flex', columnGap)}>
        {buckets.map((bucket, index) => <div key={bucket.key} className="relative h-3.5 min-w-0 flex-1">
          {shownTick(index) && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-ui-2xs text-[var(--color-text-subtle)]">{bucket.tick}</span>}
        </div>)}
      </div>
    </div>}

    {(unknownUsage > 0 || (metric === 'cost' && unknownPricing > 0) || subscription > 0 || n(data.undated_legacy_requests) > 0) && <div className="space-y-0.5 text-ui-xs text-[var(--color-text-subtle)]">
      {unknownUsage > 0 && <p>* {unknownUsage.toLocaleString()} requests did not report token usage</p>}
      {unknownPricing > 0 && <p>{unknownPricing.toLocaleString()} requests have unknown pricing and are not in the cost</p>}
      {subscription > 0 && <p>{planCost > 0 ? 'Plan requests are covered by your subscription; their cost is estimated at API list prices' : 'Subscription requests are covered by plan quotas, not API cost'}</p>}
      {n(data.undated_legacy_requests) > 0 && <p>{n(data.undated_legacy_requests)} undated historical requests excluded</p>}
    </div>}
  </div>
}

function UsageStat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="min-w-0">
    <dt className="text-ui-xs text-[var(--color-text-subtle)]">{label}</dt>
    <dd className="truncate text-ui-xl font-semibold tabular-nums text-[var(--color-text-primary)]">{value}</dd>
    <dd className="truncate text-ui-xs text-[var(--color-text-muted)]">{detail}</dd>
  </div>
}
