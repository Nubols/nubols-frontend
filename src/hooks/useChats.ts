import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { onAppResume } from '#nubols/runtime/appResume'
import { keepUnchanged } from '#nubols/lib/keepUnchanged'
import type { SidebarOrder } from '#nubols/lib/projectGroups'
import {
  fetchChats,
  fetchTerminals,
  deleteChat,
  setChatHooksPaused,
  markChatRead,
  setChatPinned,
  setChatTitle,
  setSessionCwd,
  fetchSidebarOrder,
  saveSidebarOrder,
  streamRunStatus,
  type ChatSession,
} from '#nubols/lib/api'
import type { RuntimeTransport } from '#nubols/runtime/transport'
import { useConnection } from './useConnection'

/** How often a chat whose command still runs after its reply is checked again. */
const TERMINAL_CHECK_MS = 3000

/** How long a list that failed to load waits before asking again. */
const RETRY_MS = 5000

/** A list with no answer by now is asked again: a computer that is off never refuses. */
const GIVE_UP_MS = 20_000

// Each runtime's last list, by runtime id. Switching runtime remounts the
// workspace; with this it shows the list at once instead of loading it again.
const kept = new Map<string, { chats: ChatSession[]; order: SidebarOrder }>()

/**
 * The sidebar's sessions of a runtime: the current one, or `owner`. `cacheKey`
 * names the runtime, so its list outlives a remount.
 */
export function useChats(owner?: RuntimeTransport, cacheKey?: string) {
  const cached = cacheKey === undefined ? undefined : kept.get(cacheKey)
  const [chats, setChats] = useState<ChatSession[]>(() => cached?.chats ?? [])
  // Chats with a command still running after their reply ended. Runs report
  // themselves; background terminals don't, so they are checked by asking.
  const [terminalChats, setTerminalChats] = useState<ReadonlySet<string>>(() => new Set())
  const [loading, setLoading] = useState(!cached)
  const [failed, setFailed] = useState(false)
  const [order, setOrder] = useState<SidebarOrder>(() => cached?.order ?? { chats: [], projects: [] })
  const deletedChats = useRef(new Set<string>())
  const heard = useRef({ count: 0, runs: new Map<string, { at: number; run: ChatSession['run'] }>() })
  const { connection, status, connected, disconnected } = useConnection(cacheKey)

  const refresh = useCallback(async () => {
    const asked = heard.current.count
    try {
      const list = await fetchChats(owner, AbortSignal.timeout(GIVE_UP_MS))
      setChats(previous => {
        const previousByName = new Map(previous.map(chat => [chat.name, chat]))
        return keepUnchanged(previous, list
          .filter(chat => !deletedChats.current.has(chat.name))
          .map(listed => {
            // Heard since the list was asked for: the list may be older, and
            // would take away the question a session is waiting on.
            const since = heard.current.runs.get(listed.name)
            const chat = since && since.at > asked ? { ...listed, run: since.run } : listed
            const current = previousByName.get(chat.name)
            // A refresh can have started before a streamed title event was
            // persisted. Keep an optimistic "New chat" label or a streamed
            // title instead of replacing either with the generated chat ID.
            const fetchedHasFallbackTitle = !chat.display_name || chat.display_name === chat.name
            const currentHasPreferredTitle = current && current.display_name !== current.name
            return fetchedHasFallbackTitle && currentHasPreferredTitle
              ? { ...chat, display_name: current.display_name }
              : chat
          }))
      })
      setFailed(false)
    } catch {
      // Keep the last known sidebar on transient backend/network failures.
      // Clearing it makes sessions appear to move or disappear unexpectedly.
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [owner])

  // An unreachable runtime is asked again until it answers.
  useEffect(() => {
    if (!failed) return
    const timer = window.setTimeout(() => { void refresh() }, RETRY_MS)
    return () => window.clearTimeout(timer)
  }, [failed, refresh])
  useEffect(() => { if (cacheKey !== undefined && !loading) kept.set(cacheKey, { chats, order }) }, [cacheKey, loading, chats, order])

  const refreshOrder = useCallback(async () => {
    // Without a saved order the sidebar keeps its default order.
    try {
      const saved = await fetchSidebarOrder(owner)
      setOrder(saved)
    } catch { /* keep the last one */ }
  }, [owner])

  useEffect(() => { refresh() }, [refresh])
  // Back again: what it missed, at once.
  const wasOffline = useRef(false)
  useEffect(() => {
    if (status === 'offline') wasOffline.current = true
    if (status !== 'online' || !wasOffline.current) return
    wasOffline.current = false
    void refresh()
  }, [status, refresh])
  useEffect(() => {
    let live = true
    fetchSidebarOrder(owner).then(saved => { if (live) setOrder(saved) }, () => {})
    return () => { live = false }
  }, [owner])
  useEffect(() => onAppResume(() => { void refreshOrder() }), [refreshOrder])
  // Titles and chats may have changed while the app was suspended.
  useEffect(() => onAppResume(() => { void refresh() }), [refresh])

  /** Records whether a chat has a command still running in the background. */
  const noteTerminals = useCallback((name: string, running: boolean) => {
    setTerminalChats(previous => {
      if (previous.has(name) === running) return previous
      const next = new Set(previous)
      if (running) next.add(name)
      else next.delete(name)
      return next
    })
  }, [])

  const checkTerminals = useCallback(async (name: string) => {
    try {
      const items = await fetchTerminals(name, owner)
      noteTerminals(name, items.some(item => item.running))
    } catch {
      // A deleted chat or an older runtime: nothing is known to be running.
      noteTerminals(name, false)
    }
  }, [noteTerminals, owner])

  useEffect(() => {
    const stop = streamRunStatus((event) => {
      connected()
      if (event.type === 'run_snapshot') {
        const runs = new Map(event.runs.map(run => [run.chat, run]))
        setChats(prev => keepUnchanged(prev, prev.map(chat => chat.run || runs.has(chat.name)
          ? { ...chat, run: runs.get(chat.name) ?? null } : chat)))
        return
      }

      if (event.type === 'chats_changed') {
        void refresh()
        return
      }

      if (event.type === 'chat_title') {
        setChats(prev => prev.map(chat =>
          chat.name === event.chat
            ? { ...chat, display_name: event.display_name }
            : chat,
        ))
        return
      }

      if (event.type === 'chat_unread') {
        setChats(prev => prev.map(chat => chat.name === event.chat ? { ...chat, unread: event.unread } : chat))
        return
      }

      if (event.type === 'chat_renamed') {
        setChats(prev => prev.map(chat =>
          chat.name === event.previous
            ? { ...chat, name: event.chat }
            : chat,
        ))
        void refresh()
        return
      }

      if (event.type !== 'run_status' || !event.run) return

      const { action, run } = event
      heard.current.runs.set(run.chat, { at: ++heard.current.count, run: action === 'finished' ? null : run })
      setChats(prev => prev.map(chat =>
        chat.name === run.chat
          ? { ...chat, run: action === 'finished' ? null : run }
          : chat,
      ))

      // A subagent can be created while the sidebar is open. Refresh only for
      // lifecycle events so the new tree node and updated metadata appear,
      // while ordinary status transitions remain entirely push-driven.
      if (action === 'started' || action === 'finished') void refresh()
      if (action === 'finished') void checkTerminals(run.chat)
    }, disconnected, owner)
    return stop
  }, [refresh, checkTerminals, owner, connected, disconnected])

  useEffect(() => {
    if (terminalChats.size === 0) return
    const timer = window.setInterval(() => {
      for (const name of terminalChats) void checkTerminals(name)
    }, TERMINAL_CHECK_MS)
    return () => window.clearInterval(timer)
  }, [terminalChats, checkTerminals])

  const remove = useCallback(async (name: string) => {
    deletedChats.current.add(name)
    setChats(prev => prev.filter(c => c.name !== name))
    try {
      await deleteChat(name, owner)
      // Recompute sibling/tree metadata so a new last child gets the └ marker.
      await refresh()
    } catch (error) {
      deletedChats.current.delete(name)
      await refresh()
      throw error
    }
  }, [refresh, owner])

  const removeMany = useCallback(async (names: string[]) => {
    if (names.length === 0) return
    names.forEach(name => deletedChats.current.add(name))
    const deleting = new Set(names)
    setChats(prev => prev.filter(chat => !deleting.has(chat.name)))
    // Wait for every deletion before fetching the catalog. Promise.all rejects
    // early, allowing slower successful deletions to race with that refresh.
    const results = await Promise.allSettled(names.map(name => deleteChat(name, owner)))
    const failures = results.flatMap((result, index) => {
      if (result.status === 'fulfilled') return []
      deletedChats.current.delete(names[index])
      return [result.reason]
    })
    await refresh()
    if (failures.length > 0) throw failures[0]
  }, [refresh, owner])

  const add = useCallback((
    name: string,
    agent?: string,
    session?: Pick<ChatSession, 'cwd' | 'workspace_root' | 'cwd_updated_at_ms'>,
  ) => {
    deletedChats.current.delete(name)
    setChats(prev => {
      const idx = prev.findIndex(c => c.name === name)
      if (idx !== -1) {
        const updated = [...prev]
        updated[idx] = {
          ...updated[idx],
          ...(agent ? { agent } : {}),
          ...session,
        }
        return updated
      }
      return [{ name, ...(agent ? { agent } : {}), ...session }, ...prev]
    })
  }, [])

  const toggleHooks = useCallback(async (name: string, paused: boolean) => {
    await setChatHooksPaused(name, paused, owner)
    setChats(prev => prev.map(chat =>
      chat.name === name ? { ...chat, hooks_paused: paused } : chat,
    ))
  }, [owner])

  const rename = useCallback(async (name: string, title: string) => {
    const stored = await setChatTitle(name, title, owner)
    setChats(prev => prev.map(chat => chat.name === name ? { ...chat, display_name: stored } : chat))
  }, [owner])

  const pin = useCallback(async (name: string, pinned: boolean) => {
    const at = await setChatPinned(name, pinned, owner)
    setChats(prev => prev.map(chat => chat.name === name ? { ...chat, pinned_at_ms: at } : chat))
  }, [owner])

  const markRead = useCallback(async (name: string) => {
    await markChatRead(name, owner)
    setChats(prev => prev.map(chat => chat.name === name ? { ...chat, unread: false } : chat))
  }, [owner])

  /** Shows the new order at once; a failed save puts the saved one back. */
  const reorder = useCallback(async (next: SidebarOrder) => {
    setOrder(next)
    try {
      await saveSidebarOrder(next, owner)
    } catch (error) {
      await refreshOrder()
      throw error
    }
  }, [refreshOrder, owner])

  /** Moves a session to another project folder: its working directory. */
  const move = useCallback(async (name: string, path: string) => {
    await setSessionCwd(name, path, owner)
    await refresh()
  }, [refresh, owner])

  const shownChats = useMemo(() => terminalChats.size === 0
    ? chats
    : chats.map(chat => terminalChats.has(chat.name) ? { ...chat, background_terminals: true } : chat),
  [chats, terminalChats])

  return { connection, status, chats: shownChats, loading, order, refresh, remove, removeMany, add, toggleHooks, rename, pin, markRead, reorder, move, noteTerminals }
}
