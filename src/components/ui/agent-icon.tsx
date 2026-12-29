import { createElement, useState } from 'react'
import { cn } from '#nubols/lib/utils'
import { agentColor, agentColors, agentIconName, agentIcons, machineIcons } from './agent-icons'
import type { MachineLook } from '#nubols/lib/machineLook'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip'

export function AgentIcon({ agent, size = 15, className }: { agent?: { name: string; icon?: string; color?: string } | null; size?: number; className?: string }) {
  return createElement(agentIcons[agentIconName(agent)], { size, className, style: { color: agentColor(agent) }, 'aria-hidden': true })
}

/** A machine's icon: the one chosen for it, or `fallback`. */
export function MachineIcon({ look, fallback }: { look?: MachineLook; fallback: 'laptop' | 'server' | 'cloud' }) {
  return createElement(machineIcons[machineIconName(look, fallback)], { size: 15, style: { color: agentColor(look) }, 'aria-hidden': true })
}
const machineIconName = (look: MachineLook | undefined, fallback: string) => look?.icon && Object.hasOwn(machineIcons, look.icon) ? look.icon : fallback

const tile = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-white/[0.07] text-white/60'

type IconChange = { icon: string } | { color: string }

/** An agent's icon in its tile; with onChange, clicking it opens the icons and colors to choose from. */
export function AgentIconPicker({ agent, onChange, className }: {
  agent: { name: string; icon?: string; color?: string }
  onChange?: (change: IconChange) => void
  className?: string
}) {
  if (!onChange) return <div className={cn(tile, className)}><AgentIcon agent={agent} /></div>
  return <IconPicker icons={agentIcons} current={agentIconName(agent)} color={agent.color} onChange={onChange} className={className} />
}

/** The same picker for a machine. */
export function MachineIconPicker({ look, fallback, onChange }: { look?: MachineLook; fallback: 'laptop' | 'server' | 'cloud'; onChange: (change: IconChange) => void }) {
  return <IconPicker icons={machineIcons} current={machineIconName(look, fallback)} color={look?.color} onChange={onChange} className="max-sm:size-(--control-height-field) max-sm:[&>svg]:size-[18px]" />
}

function IconPicker({ icons, current, color, onChange, className }: {
  icons: typeof agentIcons
  current: string
  color?: string
  onChange: (change: IconChange) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const tint = agentColor({ color })
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip open={open ? false : undefined}>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button type="button" aria-label="Change icon"
              className={cn(tile, 'outline-none transition-colors hover:bg-white/[0.12] hover:text-white/90 focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-1', open && 'bg-white/[0.12] text-white/90', className)}>
              {createElement(icons[current], { size: 15, style: { color: tint }, 'aria-hidden': true })}
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="top">Change icon</TooltipContent>
      </Tooltip>
      <PopoverContent side="bottom" align="start">
        <div role="listbox" aria-label="Icon" className="grid grid-cols-6 gap-0.5">
          {Object.keys(icons).map(name => (
            <button key={name} type="button" role="option" aria-selected={name === current} aria-label={name}
              onClick={() => { if (name !== current) onChange({ icon: name }); setOpen(false) }}
              className={cn('flex size-9 items-center justify-center rounded-lg text-white/60 outline-none transition-colors hover:bg-[var(--color-surface-menu-hover)] hover:text-white/90 focus-visible:bg-[var(--color-surface-menu-hover)]', name === current && 'bg-white/[0.08] text-white/90')}>
              {createElement(icons[name], { size: 16, style: { color: tint }, 'aria-hidden': true })}
            </button>
          ))}
        </div>
        {/* Stays open, so the colors can be tried on the icon. */}
        <div role="listbox" aria-label="Color" className="mt-1.5 flex justify-between border-t border-[var(--color-border-subtle)] px-0.5 pt-1.5">
          {['', ...Object.keys(agentColors)].map(name => {
            const selected = agentColor({ color: name }) === tint
            const label = name ? name[0].toUpperCase() + name.slice(1) : 'No color'
            return (
              <Tooltip key={name}>
                <TooltipTrigger asChild>
                  <button type="button" role="option" aria-selected={selected} aria-label={label} onClick={() => { if (!selected) onChange({ color: name }) }}
                    className="flex size-7 cursor-pointer items-center justify-center rounded-full outline-none transition-colors hover:bg-[var(--color-surface-menu-hover)] focus-visible:bg-[var(--color-surface-menu-hover)]">
                    <span aria-hidden="true" style={{ backgroundColor: agentColors[name] ?? 'var(--color-text-muted)' }}
                      className={cn('size-3.5 rounded-full ring-offset-2 ring-offset-[var(--color-surface-overlay)]', selected && 'ring-[1.5px] ring-[var(--color-text-primary)]')} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">{label}</TooltipContent>
              </Tooltip>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
