import { type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { StatusDot } from '#nubols/components/ui/badge'
import { Tooltip, TooltipContent, TooltipTrigger } from '#nubols/components/ui/tooltip'
import type { Connection } from '#nubols/hooks/useConnection'
import { useRuntimePlace } from '#nubols/hooks/useRuntimePlace'
import type { RuntimeTransport } from '#nubols/runtime/transport'

export interface RuntimePeer {
  id: string
  label: string
  /** As in Settings, Machines. */
  icon?: ReactNode
  transport: RuntimeTransport
  /** This device may not use it yet: the sidebar offers this instead of its sessions. */
  connect?: () => void
  /** Still being reached, from the last time the app was open: listed, but not to choose yet. */
  pending?: boolean
}

/** Runtimes the sidebar lists besides the current one (the desktop app's). */
export interface RuntimeDirectory {
  /** The current runtime. */
  id?: string
  label: string
  icon?: ReactNode
  /** What this app is, whichever runtime it uses: the foot of the sidebar names it. */
  device?: { label: string; icon: ReactNode }
  manage: () => void
  /** Offers another runtime, always in sight at the foot of the sidebar. */
  add?: () => void
  peers: RuntimePeer[]
  /** Every machine whose settings can be seen here, the current one included. */
  machines?: import('../workspace/SettingsMachines').SettingsMachine[]
  open: (id: string, chat: string) => void
  /** The runtimes' ids in the order the sidebar lists them, current included. */
  order?: string[]
  /** Switches to another runtime for a new session in one of its folders. */
  startIn?: (id: string, folder: string) => void
  /** Switches to another runtime for a new session. */
  select?: (id: string) => void
}

/**
 * One runtime's sessions under its name: the current runtime and every other
 * one use this, so they fold the same way, with the folders' slide. Space
 * follows only an open one. w-0 min-w-full: a long title
 * must not widen the scroll area, which would cut every row's faded edge.
 */
export function RuntimeSection({ label, transport, connection, unread, open, onToggle, children }: { label: string; transport?: RuntimeTransport; connection: Connection; /** Its sessions were never read. */ unread: boolean; open: boolean; onToggle: () => void; children: ReactNode }) {
  const place = useRuntimePlace(transport, connection === 'online')
  return <section aria-label={label} className={open ? 'w-0 min-w-full pb-2' : 'w-0 min-w-full'}>
    <RuntimeHeader label={label} place={place} connection={connection} open={open} onToggle={onToggle} />
    <Collapse open={open}>{unread && connection === 'offline'
      ? <p className="ml-0.5 pl-[calc((var(--control-height-row)-15px)/2)] pr-3 pb-1 text-ui-sm leading-5 text-[var(--color-text-muted)]">Can’t reach it. Check that it’s on and awake.</p>
      : children}</Collapse>
  </section>
}

/** The folders' fold: slides its rows to no height, as the main list does. */
function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const reduceMotion = useReducedMotion()
  return <motion.div
    initial={false}
    animate={open
      ? { height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }
      : { height: 0, opacity: 0, overflow: 'hidden' }}
    transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
    aria-hidden={!open || undefined}
    inert={!open || undefined}
  >{children}</motion.div>
}

/** A runtime's name above its sessions: a session-sized row in darker text,
 * starting where the 15px icons above and below it do,
 * no hover background; the chevron always shows when closed, on hover when open. */
const STATUS = {
  online: { label: 'Online', tone: 'success' },
  connecting: { label: 'Connecting…', tone: 'neutral' },
  offline: { label: 'Offline', tone: 'danger' },
} as const

/** Green while a machine can be reached, red while not; hovering says it. */
export function ConnectionDot({ connection, label = STATUS[connection].label }: { connection: Connection; label?: string }) {
  return <Tooltip>
    <TooltipTrigger asChild>
      {/* A little more than the dot for the pointer to hit; as tall as the row, the tooltip would open far from it. */}
      <span className="flex shrink-0 items-center p-1"><StatusDot tone={STATUS[connection].tone} className="opacity-55" /><span className="sr-only">{label}</span></span>
    </TooltipTrigger>
    <TooltipContent side="top" sideOffset={2}>{label}</TooltipContent>
  </Tooltip>
}

export function RuntimeHeader({ label, place, connection, open, onToggle }: { label: string; /** Where its commands run, when that is not plain. */ place?: string; connection: Connection; open: boolean; onToggle: () => void }) {
  return <button type="button" onClick={onToggle} aria-expanded={open}
    className="group/runtime sidebar-row pl-[calc((var(--control-height-row)-15px)/2)] flex cursor-pointer items-center gap-1 text-left text-ui-md font-medium text-[var(--color-text-disabled)] select-none transition-colors hover:text-[var(--color-text-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--color-status-info)]">
    <span className="truncate">{label}</span>
    {place && <span className="shrink-0 text-ui-sm font-normal">· {place}</span>}
    <ConnectionDot connection={connection} />
    {open
      ? <ChevronDown size={13} className="shrink-0 opacity-0 group-hover/runtime:opacity-100 group-focus-visible/runtime:opacity-100" />
      : <ChevronRight size={13} className="shrink-0" />}
  </button>
}

/** A runtime this device has still to connect to: its name, and the way in. */
export function RuntimeConnect({ label, onConnect }: { label: string; onConnect: () => void }) {
  return <button type="button" onClick={onConnect} aria-label={`Connect to ${label}`}
    className="sidebar-row pl-[calc((var(--control-height-row)-15px)/2)] flex w-full cursor-pointer items-center gap-2 pr-3 text-left text-ui-md font-medium text-[var(--color-text-disabled)] select-none transition-colors hover:text-[var(--color-text-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--color-status-info)]">
    <span className="min-w-0 truncate">{label}</span>
    <span className="ml-auto shrink-0 text-ui-sm text-[var(--color-text-secondary)] underline underline-offset-3">Connect</span>
  </button>
}
