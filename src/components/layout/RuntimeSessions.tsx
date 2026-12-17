import { useEffect } from 'react'
import { useStoredState } from '#nubols/hooks/useStoredState'
import { useRemembered } from '#nubols/hooks/useRemembered'
import { fetchChats, type ChatSession } from '#nubols/lib/api'
import { ChevronDown, ChevronRight } from 'lucide-react'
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

  const [expanded, setExpanded] = useStoredState(`nubols.sidebar.runtime.${peer.id}.open`, false)
  // w-0 min-w-full: like the main list, a long title must not widen the
  // scroll area (that would cut every row's faded edge).
  return <section aria-label={peer.label} className="mt-2 w-0 min-w-full">
    <RuntimeHeader label={peer.label} open={expanded} onToggle={() => setExpanded(value => !value)} />
    {expanded && !chats?.length && <p className="sidebar-row flex items-center text-ui-md text-white/35">
      {chats === undefined ? 'Loading…' : chats === null ? 'Unavailable' : 'No sessions'}
    </p>}
    {expanded && chats?.map(chat => <button key={chat.name} type="button"
      className="sidebar-row session-row hit-gap flex w-full cursor-pointer items-center rounded-xl text-left text-white/55 transition-colors duration-150 select-none [--gap:2px] hover:bg-white/[0.06] hover:text-white/90 hover:duration-0"
      onClick={() => open(peer.id, chat.name)}>
      <OverflowText text={chatRowTitle(chat)} className="text-ui-md font-medium" />
    </button>)}
  </section>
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
