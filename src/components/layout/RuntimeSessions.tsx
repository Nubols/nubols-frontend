import { useEffect, useMemo, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { parseStrings, useStoredState } from '#nubols/hooks/useStoredState'
import { projectGroups } from '#nubols/lib/projectGroups'
import { Button } from '../ui/button'
import { useRemembered } from '#nubols/hooks/useRemembered'
import { fetchChats, type ChatSession } from '#nubols/lib/api'
import { ChevronDown, ChevronRight, Folder, FolderOpen } from 'lucide-react'
import { chatRowTitle } from '#nubols/lib/chatTitle'
import { OverflowText } from '../ui/overflow-text'
import type { RuntimeTransport } from '#nubols/runtime/transport'

export interface RuntimeDirectory {
  /** The current runtime. */
  id?: string
  label: string
  manage: () => void
  peers: { id: string; label: string; transport: RuntimeTransport }[]
  open: (id: string, chat: string) => void
  /** Switches to another runtime for a new session. */
  select?: (id: string) => void
}

// Inactive runtimes contribute read-only rows. Editing, dragging, and sending
// are enabled only after mounting their own workspace and transport.
const isChatList = (value: unknown): value is ChatSession[] => Array.isArray(value)

export function RuntimeSessions({ peer, open }: {
  peer: RuntimeDirectory['peers'][number]
  open: RuntimeDirectory['open']
}) {
  const [chats, setChats] = useRemembered<ChatSession[] | null | undefined, ChatSession[]>(peer.transport, 'chats', undefined, isChatList)
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const rows = await fetchChats(peer.transport, controller.signal)
        if (!controller.signal.aborted) setChats(rows)
      } catch {
        if (!controller.signal.aborted) setChats(null)
      }
      if (!controller.signal.aborted) timer = setTimeout(refresh, 15000)
    }
    void refresh()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [peer.transport, setChats])

  const groups = useMemo(() => chats ? projectGroups(chats) : [], [chats])
  const [closedFolders, setClosedFolders] = useStoredState<string[]>(`nubols.sidebar.closed.${peer.id}`, [], parseStrings)
  const [expanded, setExpanded] = useStoredState(`nubols.sidebar.runtime.${peer.id}.open`, false)
  return <RuntimeSection label={peer.label} open={expanded} onToggle={() => setExpanded(value => !value)}>
    {!chats?.length && <p className="sidebar-row flex items-center text-ui-md text-white/35">
      {chats === undefined ? 'Loading…' : chats === null ? 'Unavailable' : 'No sessions'}
    </p>}
    {/* Grouped into project folders like the main list, folds kept per runtime. */}
    <div className="space-y-1">
      {groups.map(group => {
        const closed = closedFolders.includes(group.key)
        return <section key={group.key} aria-label={group.label}>
          {/* The main list's folder row, without its edit actions. */}
          <div title={group.path} className="sidebar-row mb-0.5 flex w-full select-none items-center rounded-xl transition-colors hover:bg-white/[0.04] hover:duration-0">
            <Button variant="ghost" aria-expanded={!closed}
              onClick={() => setClosedFolders(list => closed ? list.filter(key => key !== group.key) : [...list, group.key])}
              className="h-full min-w-0 flex-1 items-center justify-start gap-2 rounded-xl p-0 text-left text-ui-sm max-sm:text-base text-white/70 hover:bg-transparent hover:text-white/90">
              {closed ? <Folder size={13} className="shrink-0 text-white/45" /> : <FolderOpen size={13} className="shrink-0 text-white/45" />}
              <span className="truncate">{group.label}</span>
            </Button>
          </div>
          <Collapse open={!closed}>
            {group.chats.map(chat => <button key={chat.name} type="button"
              className="sidebar-row session-row hit-gap flex w-full cursor-pointer items-center rounded-xl text-left text-white/55 transition-colors duration-150 select-none [--gap:2px] hover:bg-white/[0.06] hover:text-white/90 hover:duration-0"
              onClick={() => open(peer.id, chat.name)}>
              <OverflowText text={chatRowTitle(chat)} className="text-ui-md font-medium" />
            </button>)}
          </Collapse>
        </section>
      })}
    </div>
  </RuntimeSection>
}

/**
 * One runtime's sessions under its name: the current runtime and every other
 * one use this, so they fold the same way, with the folders' slide. Without a
 * label (a lone runtime) the sessions show bare. w-0 min-w-full: a long title
 * must not widen the scroll area, which would cut every row's faded edge.
 */
export function RuntimeSection({ label, open, onToggle, children }: { label: string | null; open: boolean; onToggle: () => void; children: ReactNode }) {
  if (label === null) return <>{children}</>
  return <section aria-label={label} className="mt-2 w-0 min-w-full">
    <RuntimeHeader label={label} open={open} onToggle={onToggle} />
    <Collapse open={open}>{children}</Collapse>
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
 * no hover background; the chevron shows on hover. */
export function RuntimeHeader({ label, open, onToggle }: { label: string; open: boolean; onToggle: () => void }) {
  const chevron = 'shrink-0 opacity-0 group-hover/runtime:opacity-100 group-focus-visible/runtime:opacity-100'
  return <button type="button" onClick={onToggle} aria-expanded={open}
    className="group/runtime sidebar-row flex w-full cursor-pointer items-center gap-1 text-left text-ui-md font-medium text-[var(--color-text-disabled)] select-none transition-colors hover:text-[var(--color-text-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--color-status-info)]">
    <span className="truncate">{label}</span>
    {open ? <ChevronDown size={13} className={chevron} /> : <ChevronRight size={13} className={chevron} />}
  </button>
}
