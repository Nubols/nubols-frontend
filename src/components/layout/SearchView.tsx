import { SkeletonWhen } from '#nubols/components/ui/skeleton'
import { placeholderSearchResults } from '#nubols/lib/placeholders'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Search, Folder, MessageSquare, LoaderCircle, X } from 'lucide-react'
import { ContentContainer, PageHeader } from '#nubols/components/ui/layout'
import { Pagination } from '#nubols/components/ui/pagination'
import { Button, IconButton } from '#nubols/components/ui/button'
import { useRemembered } from '#nubols/hooks/useRemembered'
import { runtimeTransport, searchChats, type ChatSearchPage, type ChatSearchResult } from '#nubols/lib/api'
import { askMachines, firstResults, listNames, mergeResults } from '#nubols/lib/askMachines'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '#nubols/components/ui/tooltip'
import { useKeyboardHeight } from '#nubols/hooks/useKeyboardHeight'
import { KEYBOARD_GLIDE_MS, useKeyboardGlide } from '#nubols/hooks/useKeyboardGlide'
import { usePhone } from '#nubols/hooks/usePhone'
import { useOffline } from '#nubols/hooks/useConnection'
import { useListedMachines } from '#nubols/hooks/useListedMachines'
import { MachineMenu, type SettingsMachine } from '#nubols/components/workspace/SettingsMachines'
import { plainSnippet } from '#nubols/lib/promptOutline'
import { fromMatch, matchPieces, searchPattern } from '#nubols/lib/searchMatch'
import { displayChatTitle } from '#nubols/lib/chatTitle'
import { cn } from '#nubols/lib/utils'

interface Found extends Omit<ChatSearchPage, 'chats'> {
  chats: Array<ChatSearchResult & { /** Its id, with several machines. */ machine?: string }>
  /** Names of the machines whose chats are not in it. */
  missing?: string[]
}
const NONE: SettingsMachine[] = []
const isSearchPage = (value: unknown): value is Found => typeof value === 'object' && value !== null

export function SearchView({ onSelectChat, onNewChat, revision = '', machines: listed = NONE, opened = 0 }: {
  /** Changes each time the user asks for Search, which then takes the typing. */
  opened?: number
  /** `machine`: the id of the one the chat is on, when there are several. */
  onSelectChat: (name: string, machine?: string) => void
  onNewChat: () => void
  revision?: string
  /** All of them, the one in use included. With several, their chats are searched together. */
  machines?: SettingsMachine[]
}) {
  const machines = useListedMachines(listed)
  const several = machines.length > 1
  const [chosenId, setChosen] = useState<string | null>(null)
  const chosen = several ? listed.find(machine => machine.id === chosenId) ?? null : null
  const only = several ? machines.find(machine => machine.id === chosenId) ?? null : null
  const offline = useOffline(several ? machines.map(machine => machine.id) : [])
  const scope = several ? only?.id ?? 'all' : ''
  const [query, setQuery] = useState('')
  /** What the results shown are for. */
  const [answered, setAnswered] = useState('')
  const [completedRequest, setCompletedRequest] = useState<string | null>(null)
  const [found, setData] = useState<Found | null>(null)
  // The latest conversations, shown when Search opens again while they refresh.
  const [latest, setLatest] = useRemembered<Found | null, Found>(runtimeTransport(), several ? `search:${scope}` : 'search', null, isSearchPage)
  const [lastError, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(5)
  /** Rows there is room for now. The results of a new size come a moment later. */
  const [fits, setFits] = useState(5)
  const inputRef = useRef<HTMLInputElement>(null)
  const phone = usePhone()
  // The browser must not scroll to it.
  useLayoutEffect(() => { inputRef.current?.focus({ preventScroll: true }) }, [opened])
  const listRef = useRef<HTMLDivElement>(null), screenRef = useRef<HTMLElement>(null)
  const keyboard = useKeyboardHeight(phone, screenRef)
  const touched = useRef({ x: 0, y: 0 })
  // With the keyboard there is no room for the title: the results take the whole
  // height above the field, and the title is one scroll up.
  const [above, setAbove] = useState(0)
  const typing = keyboard > 0
  useLayoutEffect(() => {
    const screen = screenRef.current, list = listRef.current
    if (!screen || !list) return
    setAbove(typing ? Math.max(0, Math.round(list.getBoundingClientRect().top - screen.getBoundingClientRect().top + screen.scrollTop - (parseFloat(getComputedStyle(screen).scrollPaddingTop) || 0)) - 4) : 0)
  }, [typing])
  useKeyboardGlide(phone, screenRef, listRef, keyboard, above)
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    const element = listRef.current
    if (!element) return
    let timer = 0, size = 0
    const resize = () => {
      const next = Math.min(100, Math.max(1, Math.floor(element.clientHeight / 72)))
      if (next === size) return
      window.clearTimeout(timer)
      setFits(next)
      // Those that no longer fit fade before they are gone.
      if (phone && next < size) timer = window.setTimeout(() => setPageSize(next), KEYBOARD_GLIDE_MS)
      else setPageSize(next)
      size = next
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    return () => { window.clearTimeout(timer); observer.disconnect() }
  }, [phone])

  useEffect(() => {
    const refresh = () => setRetry(current => current + 1)
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

  const requestKey = JSON.stringify([query.trim(), pageSize, page, retry, revision, scope, offline])
  const busy = completedRequest !== requestKey
  const error = busy ? null : lastError
  const data = found ?? (busy && !lastError && !query.trim() ? latest : null)

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      const search = async (): Promise<Found> => {
        const text = query.trim(), offset = (page - 1) * pageSize
        if (!several) return searchChats(text, pageSize, offset, controller.signal)
        const off = offline.split('\n')
        if (only) {
          if (off.includes(only.id)) throw new Error(`Can’t reach ${only.label}. Check that it’s on and awake.`)
          const result = await searchChats(text, pageSize, offset, controller.signal, only.transport)
          return { ...result, chats: result.chats.map(chat => ({ ...chat, machine: only.id })) }
        }
        const asked = await askMachines(machines.filter(machine => !off.includes(machine.id)),
          (machine, signal) => firstResults((limit, from) => searchChats(text, limit, from, signal, machine.transport), offset + pageSize), controller.signal)
        const answers = asked.flatMap(({ machine, value }) => value ? [{ machine: machine.id, ...value }] : [])
        if (!answers.length) throw new Error('None of your machines can be reached.')
        return {
          chats: mergeResults(answers).slice(offset, offset + pageSize), limit: pageSize, offset,
          total: answers.reduce((sum, answer) => sum + answer.total, 0), total_chats: answers.reduce((sum, answer) => sum + answer.total_chats, 0),
          missing: machines.filter(machine => !answers.some(answer => answer.machine === machine.id)).map(machine => machine.label),
        }
      }
      void search()
        .then(result => {
          if (controller.signal.aborted) return
          setData(result)
          setAnswered(query.trim())
          if (!query.trim() && page === 1) setLatest(result)
          setError(null)
          setPage(current => Math.min(current, Math.max(1, Math.ceil(result.total / pageSize))))
        })
        .catch(reason => {
          if (!controller.signal.aborted) {
            setError(reason instanceof Error ? reason.message : 'Search is unavailable.')
            setData(null)
          }
        })
        .finally(() => { if (!controller.signal.aborted) setCompletedRequest(requestKey) })
    }, query.trim() ? 200 : 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [query, pageSize, page, retry, revision, requestKey, setLatest, machines, several, only, offline])

  const results = data?.chats ?? []
  // Of what the results are for, not of what is being typed.
  const pattern = useMemo(() => searchPattern(answered), [answered])
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / fits))
  const currentPage = Math.min(page, pages)
  // The first page, before any result arrived, shows as a skeleton.
  const firstLoad = busy && !data && !lastError
  const missing = data?.missing ?? []
  const visible: Found['chats'] = firstLoad ? placeholderSearchResults(pageSize) : results

  return (
    <section ref={screenRef} data-workspace-surface="page" className="caption-scroll-viewport flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto scroll-pt-[env(safe-area-inset-top)] [scrollbar-gutter:stable] bg-[var(--color-surface-page)] text-[var(--color-text-primary)]">
      <ContentContainer data-search-content gutter="workspace" spacing="page" width="workspace" className="flex min-h-0 flex-1 flex-col max-sm:pb-[max(var(--page-edge),env(safe-area-inset-bottom))]"
        style={keyboard ? { paddingBottom: keyboard + 12, ...(above ? { flex: 'none', height: `calc(100% + ${above}px)` } : {}) } : undefined}>
        <PageHeader title="Search"
          aside={several ? <MachineMenu of="Search" machines={listed} value={chosen} onChange={id => { setChosen(id); setPage(1); setData(null) }} all={() => { setChosen(null); setPage(1); setData(null) }} /> : undefined} />
        {/* On a phone the field is at the bottom, by the thumb and the keyboard. */}
        <label data-search-field
          onTouchStart={event => { touched.current = { x: event.touches[0].clientX, y: event.touches[0].clientY } }}
          // A tap focuses it from here: by itself, an iPhone would also scroll the page to it.
          onTouchEnd={event => {
            const { clientX, clientY } = event.changedTouches[0]
            if (!phone || document.activeElement === inputRef.current || (event.target as Element).closest('button') || Math.hypot(clientX - touched.current.x, clientY - touched.current.y) > 10) return
            event.preventDefault()
            inputRef.current?.focus({ preventScroll: true })
          }}
          className="max-sm:order-last max-sm:mt-3 max-sm:rounded-full max-sm:[--ui-border-width:0px] max-sm:bg-[var(--color-surface-sidebar)] max-sm:[background-image:linear-gradient(var(--color-surface-field),var(--color-surface-field))] max-sm:shadow-none ui-border-surface relative z-20 flex h-12 cursor-text shrink-0 items-center overflow-hidden rounded-xl bg-[var(--color-surface-panel)] shadow-[var(--shadow-surface-subtle)] focus-within:[--ui-border-color:var(--color-border-focus)]">
            <Search aria-hidden="true" size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
            <input
              ref={inputRef} type="text" enterKeyHint="search" aria-label="Search conversations" maxLength={128}
              value={query} placeholder={phone ? 'Search' : 'Search chats or projects…'}
              onChange={event => { setQuery(event.target.value); setPage(1) }}
              className="h-full min-w-0 flex-1 bg-transparent pl-11 pr-3 text-base outline-none placeholder:text-[var(--color-text-disabled)] max-sm:font-medium max-sm:placeholder:text-[var(--color-text-muted)] sm:text-sm"
            />
            {/* Going back, the field is the sidebar's again. */}
            {phone && query && <span aria-hidden="true" data-search-emptied className="pointer-events-none absolute left-11 text-base font-medium text-[var(--color-text-muted)] opacity-0">Search</span>}
            {busy && <LoaderCircle aria-hidden="true" size={15} className={cn(query ? 'mr-2' : 'mr-[15.5px]', 'shrink-0 animate-spin motion-reduce:animate-none text-[var(--color-text-muted)]')} />}
            {query && <IconButton variant="ghost" size="small" className="mr-[7px] shrink-0 rounded-md" label="Clear search" onClick={() => { setQuery(''); setPage(1) }}><X size={14} /></IconButton>}
        </label>
        <div className="flex shrink-0 items-center justify-between gap-2 py-4 max-sm:pb-1 max-sm:pt-0 text-xs text-[var(--color-text-muted)]">
          <span role="status">{answered ? 'Matching conversations' : 'Recent conversations'}{busy && <span className="sr-only">, searching</span>}</span>
          <span>{data ? `${data.total} ${answered ? 'matching ' : ''}${data.total === 1 ? 'chat' : 'chats'}` : ''}</span>
        </div>
        {missing.length > 0 && <p role="status" className="-mt-2 shrink-0 pb-3 text-xs text-[var(--color-status-warning)]">{listNames(missing)} can’t be reached, so {missing.length === 1 ? 'its' : 'their'} chats aren’t included.</p>}
        <TooltipProvider delayDuration={400}><div ref={listRef} className="min-h-0 flex-1 overflow-hidden" aria-busy={busy}>
          <SkeletonWhen loading={firstLoad} label="Loading conversations">
          <motion.div className="flex h-full flex-col" key={currentPage} initial={reducedMotion ? false : { opacity: 0, y: 5 }}
            // While typing, the results stay as they are until the next ones are here.
            animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : 0.2 }}>
            {visible.map((chat, index) => <article data-search-result data-beyond={index >= fits || undefined} inert={index >= fits} key={`${chat.machine ?? ''}/${chat.name}`} role="button" tabIndex={busy ? -1 : 0} aria-disabled={busy} onClick={() => { if (!busy) onSelectChat(chat.name, chat.machine) }} onKeyDown={event => { if (!busy && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onSelectChat(chat.name, chat.machine) } }} className="group relative flex h-[72px] w-full min-w-0 shrink-0 cursor-pointer items-center gap-3 rounded-xl px-4 max-sm:rounded-none max-sm:px-0 text-left transition-none after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-[var(--color-border-subtle)] last:after:hidden hover:bg-[var(--color-surface-hover)] hover:after:opacity-0 [&:has(+article:hover)]:after:opacity-0 sm:gap-4 sm:px-5">
              <MessageSquare size={18} className="shrink-0 max-sm:hidden text-[var(--color-text-disabled)]" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium"><Marked text={displayChatTitle(chat.display_name || chat.name)} pattern={pattern} /></div>
                <Snippet text={chat.snippet} pattern={pattern} before={phone ? 12 : 48} />
              </div>
              <div className={cn(chat.machine && !only ? 'w-[34%]' : 'w-[30%]', 'min-w-0 max-w-48 shrink-0 text-right text-xs text-[var(--color-text-muted)]')}>
                <div className="leading-5"><Tooltip>
                  <TooltipTrigger asChild><time className="leading-5" dateTime={new Date(chat.updated_at_ms).toISOString()}>{new Date(chat.updated_at_ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time></TooltipTrigger>
                  <TooltipContent>{new Date(chat.updated_at_ms).toLocaleString()}</TooltipContent>
                </Tooltip></div>
                {chat.machine && !only && <MachineOf machine={listed.find(machine => machine.id === chat.machine)} />}
                <span className={cn('flex items-center justify-end gap-1.5', chat.machine && !only ? 'mt-0.5' : 'mt-1')}><Folder size={12} className="shrink-0" /><span className="truncate"><Marked text={chat.project} pattern={pattern} /></span></span>
              </div>
            </article>)}
            {!busy && error && <div role="alert" className="py-10 text-center text-sm text-[var(--color-text-muted)]"><p>{error}</p><Button variant="ghost" className="mt-3" onClick={() => setRetry(current => current + 1)}>Retry</Button></div>}
            {!busy && !error && !results.length && <div className="grid flex-1 grid-rows-[2fr_auto_3fr] text-center text-sm text-[var(--color-text-muted)]"><div className="row-start-2 flex flex-col items-center"><Search size={24} className="mb-3" /><p>{query.trim() ? 'No conversations found.' : 'No chats yet.'}</p><p className="mt-2 text-xs">{query.trim() ? 'Try another title, project, or phrase.' : <><a href="#new-chat" onClick={event => { event.preventDefault(); onNewChat() }} className="underline underline-offset-2 hover:text-[var(--color-text-primary)]">Start a conversation</a> to see it here.</>}</p></div></div>}
          </motion.div>
          </SkeletonWhen>
        </div></TooltipProvider>
        {pages > 1 && <Pagination id="search-pagination" label="Search result pages" page={currentPage} pages={pages} onPage={setPage} />}
      </ContentContainer>
    </section>
  )
}

/** Part of a message. From the middle of one, it fades in instead of starting with "…". */
function Snippet({ text, pattern, before }: { text: string; pattern: RegExp | null; before: number }) {
  const shown = text ? fromMatch(plainSnippet(text), pattern, before) : 'No messages yet.'
  return <div className={cn('mt-1 truncate text-xs text-[var(--color-text-muted)]', shown.startsWith('…') && 'starts-cut')}><Marked text={shown.replace(/^…\s*/, '')} pattern={text ? pattern : null} /></div>
}

/** Text with what was searched for highlighted. */
function Marked({ text, pattern }: { text: string; pattern: RegExp | null }) {
  return <>{matchPieces(text, pattern).map((piece, index) => index % 2 ? <mark key={index} className="rounded-[0.2em] bg-[color-mix(in_srgb,var(--color-text-primary)_18%,transparent)] text-[var(--color-text-primary)]">{piece}</mark> : piece)}</>
}

/** The machine a result is on. */
function MachineOf({ machine }: { machine?: SettingsMachine }) {
  return machine && <span className="flex items-center justify-end gap-1.5 text-[var(--color-text-secondary)]">
    <span aria-hidden="true" className="shrink-0 [&>svg]:size-3">{machine.icon}</span><span className="truncate">{machine.label}</span>
  </span>
}
