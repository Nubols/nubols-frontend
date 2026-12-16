import { useEffect } from 'react'
import { useRemembered } from '#nubols/hooks/useRemembered'
import { fetchChats, type ChatSession } from '#nubols/lib/api'
import { displayChatTitle } from '#nubols/lib/chatTitle'
import type { RuntimeTransport } from '#nubols/runtime/transport'

export interface RuntimeDirectory {
  label: string
  manage: () => void
  peers: { id: string; label: string; transport: RuntimeTransport }[]
  open: (id: string, chat: string) => void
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

  return <section aria-label={peer.label} className="mt-2 border-t border-white/10 pt-2">
    <h3 className="truncate px-3 py-1 text-ui-xs font-medium text-white/65">{peer.label}</h3>
    {!chats?.length && <p className="px-3 py-1 text-ui-xs text-white/45">
      {chats === undefined ? 'Loading…' : chats === null ? 'Unavailable' : 'No sessions'}
    </p>}
    {chats?.map(chat => <button key={chat.name} type="button" title={chat.cwd}
      className="block w-full truncate rounded-xl px-3 py-1.5 text-left text-ui-sm text-white/80 hover:bg-white/[0.06]"
      onClick={() => open(peer.id, chat.name)}>
      {chat.parent_chat && '↳ '}{chat.display_name || displayChatTitle(chat.name)}
    </button>)}
  </section>
}
