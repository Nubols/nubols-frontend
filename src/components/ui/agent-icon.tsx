import { createElement, useState } from 'react'
import { cn } from '#nubols/lib/utils'
import { agentIconName, agentIcons } from './agent-icons'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip'

export function AgentIcon({ agent, size = 15, className }: { agent?: { name: string; icon?: string } | null; size?: number; className?: string }) {
  return createElement(agentIcons[agentIconName(agent)], { size, className, 'aria-hidden': true })
}

const tile = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-white/[0.07] text-white/60'

/** An agent's icon in its tile; with onChange, clicking it opens the icons to choose from. */
export function AgentIconPicker({ agent, onChange, className }: {
  agent: { name: string; icon?: string }
  onChange?: (icon: string) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  if (!onChange) return <div className={cn(tile, className)}><AgentIcon agent={agent} /></div>
  const current = agentIconName(agent)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip open={open ? false : undefined}>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button type="button" aria-label="Change icon"
              className={cn(tile, 'outline-none transition-colors hover:bg-white/[0.12] hover:text-white/90 focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-1', open && 'bg-white/[0.12] text-white/90', className)}>
              <AgentIcon agent={agent} />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="top">Change icon</TooltipContent>
      </Tooltip>
      <PopoverContent side="bottom" align="start" className="p-1.5">
        <div role="listbox" aria-label="Icon" className="grid grid-cols-6 gap-0.5">
          {Object.keys(agentIcons).map(name => (
            <button key={name} type="button" role="option" aria-selected={name === current} aria-label={name}
              onClick={() => { if (name !== current) onChange(name); setOpen(false) }}
              className={cn('flex size-9 items-center justify-center rounded-lg text-white/60 outline-none transition-colors hover:bg-[var(--color-surface-menu-hover)] hover:text-white/90 focus-visible:bg-[var(--color-surface-menu-hover)]', name === current && 'bg-white/[0.08] text-white/90')}>
              {createElement(agentIcons[name], { size: 16, 'aria-hidden': true })}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
