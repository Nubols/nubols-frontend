import { useLayoutEffect, useRef } from 'react'
import { Shield, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip'
import { capabilityMetadata, type CapabilityKind } from './capability-metadata'
import { ModelCompanyIcon, ModelSourceIcon } from './model-icon'
import { cn } from '#nubols/lib/utils'
import type { SecurityMode } from '#nubols/lib/api'
import { effortLabel, modelName } from './runtime-metadata-utils'

export function ModelIdentity({
  model,
  name,
  provider,
  effort,
  unavailable = false,
  className,
}: {
  model: string
  /** The catalog name; without it one made from the model ID is shown. */
  name?: string
  provider?: string
  effort?: string
  unavailable?: boolean
  className?: string
}) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', unavailable && 'text-[var(--color-status-warning)]', className)}>
      {unavailable ? <TriangleAlert size={13} className="shrink-0" /> : <ModelCompanyIcon model={model} provider={provider} />}
      <ModelName name={modelName(name?.trim() || model)} />
      {effort && (
        <>
          <span className="shrink-0 text-[var(--color-text-muted)]">{effortLabel(effort)}</span>
        </>
      )}
    </span>
  )
}

/** A model name whose trailing version ("Claude Haiku 4.5") drops whole when
    the name does not fit, instead of the name ending in an ellipsis. */
function ModelName({ name }: { name: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const base = /^(.*\S)\s+v?\d[\w.-]*$/.exec(name)?.[1]
  useLayoutEffect(() => {
    const element = ref.current
    if (!element || !base) return
    const [full, short] = element.children as unknown as [HTMLElement, HTMLElement]
    const fit = () => {
      full.hidden = false
      short.hidden = true
      const overflows = full.scrollWidth > full.clientWidth
      full.hidden = overflows
      short.hidden = !overflows
    }
    fit()
    // The short name never grows back by itself: watch the row it sits in.
    const observer = new ResizeObserver(fit)
    observer.observe(element.closest('button')?.parentElement ?? element)
    return () => observer.disconnect()
  }, [base, name])
  if (!base) return <span className="min-w-0 truncate">{name}</span>
  return (
    <span ref={ref} className="flex min-w-0">
      <span className="min-w-0 truncate">{name}</span>
      <span hidden className="min-w-0 truncate">{base}</span>
    </span>
  )
}

export function ModelOption({ active, model, provider, title, unavailable, onConfigure, onClick }: {
  active: boolean
  model: string
  provider?: string
  title: string
  /** Why it cannot be chosen now. */
  unavailable?: string
  /** Opens where that is fixed, in place of choosing it. */
  onConfigure?: () => void
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      disabled={Boolean(unavailable) && !onConfigure}
      onClick={unavailable ? onConfigure : onClick}
      className={cn(
        'disabled:pointer-events-none mobile-menu-control flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 max-sm:py-1.5 text-left transition-colors duration-100',
        active ? 'bg-white/[0.08]' : 'hover:bg-[var(--color-surface-menu-hover)]',
      )}
    >
      <ModelCompanyIcon model={model} provider={provider} />
      <span className={cn('mobile-menu-label min-w-0 truncate text-ui-sm font-medium', unavailable ? 'text-[var(--color-text-disabled)]' : active ? 'text-white/90' : 'text-white/65')}>
        {title}
        {unavailable && <span className="block truncate text-ui-xs font-normal text-[var(--color-status-warning)]">{onConfigure ? <LinkedEnd className="underline underline-offset-2" text={unavailable} /> : unavailable}</span>}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1.5">
        <ModelSourceIcon model={model} provider={provider} />
      </span>
    </button>
  )
}

export function SecurityModeIcon({ mode, size = 15, className }: {
  mode: SecurityMode
  size?: number
  className?: string
}) {
  if (mode === 'sandbox') {
    return <ShieldCheck size={size} className={cn('shrink-0 text-[var(--color-status-success)]', className)} />
  }
  if (mode === 'full') {
    return <ShieldAlert size={size} className={cn('shrink-0 text-amber-400/75', className)} />
  }
  return <Shield size={size} className={cn('shrink-0 text-white/40', className)} />
}

/** An icon and a count, such as "3 skills", as on the agent cards. */
export function InlineCapabilityCount({ kind, count }: { kind: CapabilityKind | 'tools'; count: number }) {
  const metadata = capabilityMetadata[kind]
  const Icon = metadata.icon
  const label = `${count} ${count === 1 ? metadata.singular : metadata.plural}`
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span aria-label={label} className="inline-flex shrink-0 items-center gap-1">
          <Icon aria-hidden="true" size={12} />
          <span aria-hidden="true">{count}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  )
}

/** A reason whose last word ("connected", "running") shows that it leads somewhere. */
function LinkedEnd({ text, className }: { text: string; className: string }) {
  const end = text.lastIndexOf(' ') + 1
  return <>{text.slice(0, end)}<span className={className}>{text.slice(end)}</span></>
}
