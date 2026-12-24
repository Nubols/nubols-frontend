import { useState, type ReactNode } from 'react'
import { shownPolicy, withToolPolicy, type ToolPolicies } from '#nubols/lib/toolPolicy'
import { cn } from '#nubols/lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from './popover'

const policies = [
  { value: '', label: 'Off' },
  { value: 'ask', label: 'Ask' },
  { value: 'allow', label: 'Allow' },
] as const

const formatTool = (name: string) => name.replace(/[-_]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())

/**
 * Which native tools an agent may use. `ordinary` is what the Default agent
 * gives without a list of its own; other agents have just the tools they list.
 */
export function ToolPolicyPicker({ names, tools, ordinary, onChange, side = 'bottom', align = 'end', children }: {
  names: string[]
  tools: ToolPolicies
  ordinary?: ToolPolicies
  onChange: (tools: ToolPolicies) => void
  side?: 'top' | 'bottom'
  align?: 'start' | 'end'
  /** The button that opens it. */
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const inherits = Boolean(ordinary) && Object.keys(tools).length === 0
  const shown = inherits ? ordinary! : tools
  const all = [...new Set([...names, ...Object.keys(shown)])].sort()
  const on = all.filter(name => shownPolicy(shown[name])).length
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent side={side} align={align} collisionPadding={8} className="w-[22rem] max-w-[calc(100vw-1rem)] p-0" onOpenAutoFocus={event => event.preventDefault()}>
        <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-ui-sm font-medium text-white/90">Tools <span className="font-normal text-[var(--color-text-muted)]">{on} of {all.length} on</span></p>
            <p className="text-ui-xs text-[var(--color-text-muted)]">Full access skips Ask.</p>
          </div>
          {!inherits && Object.keys(tools).length > 0 && (
            <button type="button" onClick={() => onChange({})}
              className="shrink-0 rounded-md px-2 py-1 text-ui-xs text-[var(--color-text-muted)] outline-none transition-colors hover:bg-[var(--color-surface-menu-hover)] hover:text-white/90 focus-visible:bg-[var(--color-surface-menu-hover)]">
              {ordinary ? 'Use defaults' : 'Turn all off'}
            </button>
          )}
        </div>
        <div className="max-h-72 overflow-y-auto py-1.5">
          {all.map(name => {
            const value = shownPolicy(shown[name])
            return (
              <div key={name} className="flex items-center justify-between gap-3 px-3 py-1">
                <span className={cn('min-w-0 truncate text-ui-sm', value ? 'text-white/85' : 'text-[var(--color-text-muted)]')}>{formatTool(name)}</span>
                <div role="radiogroup" aria-label={formatTool(name)} className="flex shrink-0 rounded-lg bg-[var(--color-surface-input)] p-0.5">
                  {policies.map(policy => (
                    <button key={policy.label} type="button" role="radio" aria-checked={value === policy.value}
                      onClick={() => { if (value !== policy.value) onChange(withToolPolicy(tools, name, policy.value, ordinary)) }}
                      className={cn(
                        'h-6 min-w-11 rounded-md px-2 text-ui-xs outline-none transition-colors max-sm:h-9 max-sm:min-w-12 focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)]',
                        value === policy.value
                          ? cn('bg-white/[0.12]', policy.value ? 'text-white/90' : 'text-white/60')
                          : 'text-[var(--color-text-subtle)] hover:text-white/80',
                      )}>
                      {policy.label}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
