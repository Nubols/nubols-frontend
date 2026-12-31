import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { CheckCircle2, Folder, FolderOpen, Globe2, MessagesSquare, Plus, Terminal, Trash2 } from 'lucide-react'
import { ContextSelect } from '#nubols/components/ui/context-select'
import { Button } from '#nubols/components/ui/button'
import { PageClose } from '#nubols/components/ui/page-close'
import { PageDelete, PageNew, PageSave } from '#nubols/components/ui/page-save'
import { PhonePage } from '#nubols/components/ui/phone-page'
import { NARROW_QUERY, usePhone } from '#nubols/hooks/usePhone'
import { DocumentAsideContext } from '#nubols/hooks/documentAside'
import { useMediaQuery } from '#nubols/hooks/useMediaQuery'
import { ContentContainer, PageHeader } from '#nubols/components/ui/layout'
import { HelpHint } from '#nubols/components/ui/help-hint'
import { capabilityHelp } from '#nubols/lib/capabilityHelp'
import { DocumentAside, DocumentBody, DocumentEditor, DocumentField, DocumentIdentity, DocumentLayout, DocumentPanel, DocumentPanelGroup, DocumentSection } from '#nubols/components/ui/document-editor'
import { Tabs, TabsList, TabsTrigger } from '#nubols/components/ui/tabs'
import { capabilityKinds, capabilityMetadata, type CapabilityKind } from '../ui/capability-metadata'
import { MetadataChip } from '../ui/metadata-chip'
import { Checkbox } from '../ui/form'
import { SkeletonWhen } from '#nubols/components/ui/skeleton'
import { PLACEHOLDER_CAPABILITIES } from '#nubols/lib/placeholders'
import {
  deleteCapability, fetchConfigurationEntry, fetchConfigurationDocument, fetchCapabilities, isCapabilityCatalog, requireProjectRules, runtimeTransport, saveFileCapability, saveHook, saveMcp,
  type CapabilityCatalog, type CapabilityFileInfo, type HookInfo, type McpInfo,
} from '#nubols/lib/api'
import { cn } from '#nubols/lib/utils'
import { getRuntimeHostServices } from '#nubols/runtime/hostServices'
import { rememberRuleFolder, ruleFolders, savedRuleFolders } from '#nubols/lib/ruleFolders'
import { projectDirectoryLabel } from '#nubols/lib/workspacePath'
import type { RuntimeTransport } from '#nubols/runtime/transport'
import { useRemembered } from '#nubols/hooks/useRemembered'

interface Props {
  mcps: McpInfo[]
  onRefresh: () => Promise<void>
  /** Folders of the user's chats: the projects a rule can belong to. */
  chatFolders?: Array<string | undefined>
  runtimeFolder?: string
  /** The machine whose capabilities these are; the one in use by default. */
  owner?: RuntimeTransport
  /** Beside the title, to choose another machine. */
  machineMenu?: React.ReactNode
  /** Why these cannot be changed from here: they are only shown. */
  locked?: string
  /** In place of the list, when the machine cannot be reached. */
  unreachable?: string
  /** Whether this computer's folder picker shows that machine's folders. */
  canBrowse?: boolean
}
/** Where a new rule goes, besides a project's folder. */
const ALL_CHATS = 'all', OTHER_FOLDER = 'other'
type Tab = CapabilityKind
const tabs: Array<{ id: Tab; label: string; icon: React.ReactNode; detail: string }> = capabilityKinds.map(id => {
  const metadata = capabilityMetadata[id]
  const Icon = metadata.icon
  return { id, label: metadata.plural, icon: <Icon size={13} />, detail: metadata.detail }
})
const emptyCatalog: CapabilityCatalog = { mcps: [], skills: [], commands: [], hooks: [], rules: [], tools: [] }
const inputClass = 'ui-border-control w-full resize-none rounded-[var(--radius-control)] bg-[var(--color-surface-input)] px-3 py-2 text-ui-sm text-white/80 placeholder:text-[var(--color-text-disabled)] outline-none focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-1'
// One line, as tall as the selects beside it.
const fieldClass = cn(inputClass, 'mobile-control h-[var(--control-height-field)]')
const statusClass = 'mb-4 flex min-h-[var(--control-height-field)] flex-wrap items-center gap-x-4 gap-y-2 rounded-[var(--radius-control)] bg-[var(--color-surface-recessed)] px-3 py-2 text-ui-xs text-white/42'
const surfaceShadow = { boxShadow: 'var(--shadow-surface-subtle)' }
const capabilitySignature = (value: Record<string, unknown>) => JSON.stringify(value)
const blankEditor = { name: '', description: '', content: '', transport: 'http', event: 'webhook', detail: '', envJson: '', headersJson: '', includeText: '', excludeText: '', excluded: false, hookDefault: false, filterJson: '', every: '', at: '', secret: '', telegramToken: '' }
const emptySignature = capabilitySignature(blankEditor)
function parseJsonObject(text: string, label: string): Record<string, string> | undefined {
  if (!text.trim()) return undefined
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch { throw new Error(`${label} must be valid JSON.`) }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${label} must be a JSON object.`)
  return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, String(value)]))
}

const fileName = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-')

function parseCommandLine(value: string): string[] {
  const tokens: string[] = []
  const pattern = /"([^"\\]*(?:\\.[^"\\]*)*)"|'([^'\\]*(?:\\.[^'\\]*)*)'|([^\s]+)/g
  for (const match of value.trim().matchAll(pattern)) {
    tokens.push((match[1] ?? match[2] ?? match[3]).replace(/\\([\\"'])/g, '$1'))
  }
  return tokens
}

export function ConnectionsView({ mcps, onRefresh, chatFolders, runtimeFolder, owner = runtimeTransport(), machineMenu, locked, unreachable, canBrowse = true }: Props) {
  const fieldId = useId()
  const reduceMotion = useReducedMotion()
  const [tab, setTab] = useState<Tab>('mcps')
  // Null until loaded. Kept between visits: reopening shows the last catalog while it refreshes.
  const [loadedCatalog, setCatalog] = useRemembered<CapabilityCatalog | null, CapabilityCatalog>(owner, 'capabilities-and-projects', null, isCapabilityCatalog)
  const [catalogFailed, setCatalogFailed] = useState(false)
  const catalogLoaded = loadedCatalog !== null || catalogFailed
  const catalog = useMemo(() => loadedCatalog ?? { ...emptyCatalog, mcps }, [loadedCatalog, mcps])
  const [sharedRevision, setSharedRevision] = useState('')
  const [documentRevision, setDocumentRevision] = useState('missing')
  const editorRequest = useRef(0)
  const [editing, setEditing] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [content, setContent] = useState('')
  const [transport, setTransport] = useState<'http' | 'stdio'>('http')
  const [event, setEvent] = useState<HookInfo['event']>('webhook')
  const [detail, setDetail] = useState('')
  const [envJson, setEnvJson] = useState('')
  const [headersJson, setHeadersJson] = useState('')
  const [includeText, setIncludeText] = useState('')
  const [excludeText, setExcludeText] = useState('')
  const [excluded, setExcluded] = useState(false)
  const [hookDefault, setHookDefault] = useState(false)
  const [filterJson, setFilterJson] = useState('')
  const [every, setEvery] = useState('')
  const [at, setAt] = useState('')
  const [secret, setSecret] = useState('')
  const [telegramToken, setTelegramToken] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [loadingItem, setLoadingItem] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const phone = usePhone(), narrow = useMediaQuery(NARROW_QUERY)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const catalogScrollTop = useRef(0)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [originalSignature, setOriginalSignature] = useState(emptySignature)

  // As text, so a new list of the same chats asks for nothing again.
  const [savedFolders, setSavedFolders] = useState(savedRuleFolders)
  const folderKey = JSON.stringify(ruleFolders(chatFolders ?? [], savedFolders, runtimeFolder))
  const folders = useMemo(() => JSON.parse(folderKey) as string[], [folderKey])
  const [place, setPlace] = useState<string>(ALL_CHATS)
  const [otherFolder, setOtherFolder] = useState('')
  const [editingFolder, setEditingFolder] = useState<string>()
  // The runtime's own rules folder, as it reports it.
  const [rulesDirectory, setRulesDirectory] = useState('')
  const newRuleFolder = place === OTHER_FOLDER ? otherFolder.trim() : place === ALL_CHATS ? undefined : place

  const refresh = useCallback(async (extra?: string) => {
    const next = await fetchCapabilities(extra && !folders.includes(extra) ? [extra, ...folders] : folders, owner)
    setCatalog(next)
  }, [owner, folders, setCatalog])
  useEffect(() => {
    let active = true
    void fetchCapabilities(folders, owner).then(next => { if (active) setCatalog(next) })
      .catch(() => { if (active) setCatalogFailed(true) })
    return () => { active = false }
  }, [mcps, owner, folders, setCatalog])

  const resetExtended = () => { setEnvJson(''); setHeadersJson(''); setIncludeText(''); setExcludeText(''); setExcluded(false); setHookDefault(false); setFilterJson(''); setEvery(''); setAt(''); setSecret(''); setTelegramToken('') }
  const resetEditor = () => { editorRequest.current++; setLoadingItem(false); setDocumentRevision('missing'); setSharedRevision(''); setCreating(false); setEditing(null); setName(''); setDescription(''); setContent(''); setTransport('http'); setEvent('webhook'); setDetail(''); resetExtended(); setPlace(ALL_CHATS); setOtherFolder(''); setEditingFolder(undefined); setFeedback(null); setConfirmDelete(false); setOriginalSignature(emptySignature) }
  const closeEditor = () => {
    resetEditor()
    if (!phone) requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: catalogScrollTop.current }))
  }
  const beginNew = () => {
    catalogScrollTop.current = scrollRef.current?.scrollTop ?? 0
    resetEditor(); setCreating(true); setOriginalSignature(emptySignature)
    if (tab === 'rules') {
      void fetchConfigurationDocument('rules', 'new', undefined, owner).then(doc => setRulesDirectory(doc.source.replace(/[^\\/]*$/, ''))).catch(() => {})
    }
    if (tab === 'hooks') {
      const request = editorRequest.current
      void fetchConfigurationEntry('hooks', '__new__', owner).then(entry => {
        if (request === editorRequest.current) setSharedRevision(entry.shared_revision ?? '')
      }).catch(error => {
        if (request === editorRequest.current) setFeedback(error instanceof Error ? error.message : 'Failed to load shared hook configuration.')
      })
    }
    if (!phone) requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 0 }))
  }
  const switchTab = (nextTab: Tab) => {
    if (nextTab === tab) return
    resetEditor()
    setTab(nextTab)
  }
  const items = useMemo(() => (catalogLoaded ? catalog : PLACEHOLDER_CAPABILITIES)[tab] ?? [], [catalog, catalogLoaded, tab])
  const activeItem = editing ? (items as Array<McpInfo | CapabilityFileInfo | HookInfo>).find(item => item.name === editing && (item as CapabilityFileInfo).folder === editingFolder) : undefined
  const currentEditor = { name, description, content, transport, event, detail, envJson, headersJson, includeText, excludeText, excluded, hookDefault, filterJson, every, at, secret, telegramToken }
  const currentSignature = capabilitySignature(currentEditor)
  const hasChanges = currentSignature !== originalSignature

  const showItem = (item: McpInfo | CapabilityFileInfo | HookInfo) => {
    setCreating(true); setEditing(item.name); setEditingFolder((item as CapabilityFileInfo).folder); setName(item.name); setFeedback(null)
    if (tab === 'mcps') {
      const mcp = item as McpInfo
      const nextDescription = mcp.description ?? ''
      const nextDetail = mcp.transport === 'http' ? (mcp.url ?? '') : (mcp.command ?? []).join(' ')
      const nextEnv = mcp.env ? JSON.stringify(mcp.env, null, 2) : ''
      const nextHeaders = mcp.headers ? JSON.stringify(mcp.headers, null, 2) : ''
      const nextInclude = (mcp.include ?? []).join('\n')
      const nextExclude = (mcp.exclude ?? []).join('\n')
      setDescription(nextDescription); setTransport(mcp.transport); setContent(''); setEvent('webhook'); setDetail(nextDetail)
      setEnvJson(nextEnv); setHeadersJson(nextHeaders); setIncludeText(nextInclude); setExcludeText(nextExclude); setExcluded(mcp.excluded_by_default)
      setHookDefault(false); setFilterJson(''); setEvery(''); setAt(''); setSecret(''); setTelegramToken('')
      setOriginalSignature(capabilitySignature({ ...blankEditor, name: item.name, description: nextDescription, transport: mcp.transport, detail: nextDetail, envJson: nextEnv, headersJson: nextHeaders, includeText: nextInclude, excludeText: nextExclude, excluded: mcp.excluded_by_default }))
    } else if (tab === 'hooks') {
      const hook = item as HookInfo
      const nextContent = hook.prompt ?? ''
      const nextDetail = hook.path ?? ''
      const nextFilter = hook.filter && Object.keys(hook.filter).length ? JSON.stringify(hook.filter, null, 2) : ''
      setDescription(''); setTransport('http'); setEvent(hook.event); setContent(nextContent); setDetail(nextDetail)
      setEnvJson(''); setHeadersJson(''); setIncludeText(''); setExcludeText(''); setExcluded(false)
      setHookDefault(Boolean(hook.default)); setFilterJson(nextFilter); setEvery(hook.every ?? ''); setAt(hook.at ?? ''); setSecret(hook.secret ?? ''); setTelegramToken(hook.telegram_token ?? '')
      setOriginalSignature(capabilitySignature({ ...blankEditor, name: item.name, content: nextContent, event: hook.event, detail: nextDetail, hookDefault: Boolean(hook.default), filterJson: nextFilter, every: hook.every ?? '', at: hook.at ?? '', secret: hook.secret ?? '', telegramToken: hook.telegram_token ?? '' }))
    } else {
      const file = item as CapabilityFileInfo
      const nextDescription = file.description ?? ''
      const nextContent = file.content ?? ''
      setDescription(nextDescription); setContent(nextContent); setTransport('http'); setEvent('webhook'); setDetail('')
      resetExtended()
      setOriginalSignature(capabilitySignature({ ...blankEditor, name: item.name, description: nextDescription, content: nextContent }))
    }
  }

  const editItem = async (listed: McpInfo | CapabilityFileInfo | HookInfo) => {
    const request = ++editorRequest.current
    catalogScrollTop.current = scrollRef.current?.scrollTop ?? 0
    // Opens at once with what the list has. It can be changed when the saved
    // values are here, as the list may leave some out.
    setLoadingItem(true); showItem(listed)
    if (!phone) requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 0 }))
    if (locked) return
    let item = listed
    try {
      if (tab === 'mcps' || tab === 'hooks') {
        const entry = await fetchConfigurationEntry(tab, item.name, owner)
        if (request !== editorRequest.current) return
        setDocumentRevision(entry.revision)
        setSharedRevision(entry.shared_revision ?? '')
        if (entry.exists) item = { ...item, ...entry.value } as McpInfo | HookInfo
      } else {
        const doc = await fetchConfigurationDocument(tab, item.name, (item as CapabilityFileInfo).folder, owner)
        if (request !== editorRequest.current) return
        setDocumentRevision(doc.revision)
        if (doc.exists) item = { ...item, content: doc.skill?.content ?? doc.content,
          description: doc.skill?.description ?? (item as CapabilityFileInfo).description }
      }
    } catch (error) {
      if (request === editorRequest.current) setFeedback(error instanceof Error ? error.message : 'Failed to load capability.')
      return
    }
    showItem(item); setLoadingItem(false)
  }

  const submit = async () => {
    const cleanName = editing ?? fileName(name)
    if (!cleanName) { setFeedback('Add a name before saving.'); return }
    const folder = tab !== 'rules' ? undefined : editing ? editingFolder : newRuleFolder
    if (folder === '') { setFeedback('Choose the folder this rule is for.'); return }
    setSaving(true); setFeedback(null)
    try {
      if (tab === 'mcps') {
        const command = parseCommandLine(detail)
        const env = parseJsonObject(envJson, 'Environment variables') ?? {}
        const headers = parseJsonObject(headersJson, 'Headers') ?? {}
        const include = includeText.split(/\r?\n/).map(value => value.trim()).filter(Boolean)
        const exclude = excludeText.split(/\r?\n/).map(value => value.trim()).filter(Boolean)
        if (transport === 'http' && !detail.trim()) throw new Error('Add the MCP server URL.')
        if (transport === 'stdio' && command.length === 0) throw new Error('Add at least one command token.')
        await saveMcp({ name: cleanName, description: description.trim(), transport,
          url: transport === 'http' ? detail.trim() : undefined,
          command: transport === 'stdio' ? command : undefined,
          env: transport === 'stdio' ? env : undefined,
          headers: transport === 'http' ? headers : undefined,
          include,
          exclude,
          excluded_by_default: excluded }, documentRevision, owner)
        await onRefresh()
      } else if (tab === 'hooks') {
        let filter: Record<string, unknown> | undefined
        if (filterJson.trim()) {
          try { filter = JSON.parse(filterJson) as Record<string, unknown> } catch { throw new Error('Filter must be valid JSON.') }
          if (!filter || typeof filter !== 'object' || Array.isArray(filter)) throw new Error('Filter must be a JSON object.')
        }
        if (!content.trim()) throw new Error('Add a prompt template.')
        if ((event === 'webhook' || event === 'file') && !detail.trim()) throw new Error('Add the hook path.')
        if (event === 'cron' && !every.trim() && !at.trim()) throw new Error('Add an interval, a time of day, or both.')
        const hook: Omit<HookInfo, 'name'> = { event, prompt: content, default: hookDefault, filter }
        if (event === 'webhook' || event === 'file') hook.path = detail.trim()
        if (event === 'webhook') hook.secret = secret.trim()
        if (event === 'cron') { hook.every = every.trim(); hook.at = at.trim() }
        if (event === 'telegram' && telegramToken.trim()) hook.telegram_token = telegramToken.trim()
        await saveHook(cleanName, hook, documentRevision, sharedRevision, owner)
      } else {
        let source = content
        if (tab === 'skills') source = `---\nname: ${cleanName}\ndescription: ${description.trim()}\n---\n\n${content.trim()}\n`
        if (folder) await requireProjectRules(owner)
        await saveFileCapability(tab, cleanName, source, documentRevision, folder, owner)
        if (folder) { rememberRuleFolder(folder); setSavedFolders(savedRuleFolders()) }
      }
      await refresh(folder); closeEditor()
    } catch (error) { setFeedback(error instanceof Error ? error.message : 'Failed to save capability.') }
    finally { setSaving(false) }
  }
  const removeCurrent = async (confirmed = confirmDelete) => {
    if (!editing) return
    if (!confirmed) { setConfirmDelete(true); return }
    setSaving(true); setFeedback(null)
    try { await deleteCapability(tab, editing, documentRevision, editingFolder, owner); await onRefresh(); await refresh(); closeEditor() }
    catch (error) { setFeedback(error instanceof Error ? error.message : 'Failed to delete capability.') }
    finally { setSaving(false) }
  }

  const singular = tabs.find(value => value.id === tab)?.label.slice(0, -1) ?? 'Capability'

  // On phones it opens on a page of its own, over the list.
  const newLabel = `New ${tabs.find(value => value.id === tab)?.label.slice(0, -1)}`
  const inPlace = creating && !phone
  // The others have no settings.
  const inPanel = inPlace && !narrow && (tab === 'mcps' || tab === 'hooks')
  const title = <span className="flex min-w-0 items-center gap-1.5"><span className="truncate">{locked ? singular : `${editing ? 'Edit' : 'Create'} ${singular}`}</span><HelpHint label={capabilityHelp[tab].question}>{capabilityHelp[tab].text}</HelpHint></span>
  const note = locked && !unreachable && <div className="shader-legible mb-4 text-ui-sm leading-5 text-[var(--color-text-secondary)]"><p>{locked}</p></div>
  const save = !locked && <PageSave saving={saving} disabled={saving || loadingItem || !hasChanges} onClick={submit}>{editing ? 'Save changes' : `Save ${singular}`}</PageSave>
  const remove = !locked && (editing || feedback) && <div className="mt-5 flex items-center gap-3">{editing && <Button variant="danger" disabled={saving || loadingItem} onClick={() => void removeCurrent()}><Trash2 size={13} />{confirmDelete ? 'Confirm delete' : 'Delete'}</Button>}<p className="text-ui-sm text-[var(--color-status-danger)]">{feedback}</p></div>
  const editor = <DocumentEditor className="mb-5" inert={loadingItem}>
    <DocumentLayout aside={tab === 'mcps' ? <DocumentPanel>
      <DocumentPanelGroup title="Tools">
        <DocumentField htmlFor={`${fieldId}-include`} title="Included tools" description="Allowlist, one tool per line."><textarea id={`${fieldId}-include`} aria-describedby={`${fieldId}-include-description`} value={includeText} onChange={e => setIncludeText(e.target.value)} className={cn(inputClass, 'min-h-24 font-mono leading-5')} placeholder="All tools" /></DocumentField>
        <DocumentField htmlFor={`${fieldId}-exclude`} title="Excluded tools" description="Denylist, one tool per line."><textarea id={`${fieldId}-exclude`} aria-describedby={`${fieldId}-exclude-description`} value={excludeText} onChange={e => setExcludeText(e.target.value)} className={cn(inputClass, 'min-h-24 font-mono leading-5')} placeholder="No tools" /></DocumentField>
      </DocumentPanelGroup>
      <DocumentPanelGroup title="Sessions">
        <DocumentField title="Default sessions" description="Whether new sessions load this MCP automatically."><Checkbox appearance="field" checked={excluded} onChange={e => setExcluded(e.target.checked)} label="Exclude by default" /></DocumentField>
      </DocumentPanelGroup>
    </DocumentPanel> : tab === 'hooks' ? <DocumentPanel>
      <DocumentPanelGroup title="Trigger">
        <DocumentField title="Event" description="The event source that starts this hook."><ContextSelect appearance="row" value={event} onChange={setEvent} ariaLabel="Hook event" options={[{ value: 'webhook', label: 'Webhook' }, { value: 'cron', label: 'Cron' }, { value: 'telegram', label: 'Telegram' }, { value: 'file', label: 'File' }]} contentWidth="w-72" side="bottom" /></DocumentField>
        {(event === 'webhook' || event === 'file') && <DocumentField htmlFor={`${fieldId}-path`} title="Path" description={event === 'webhook' ? 'The incoming webhook route.' : 'The file path to watch.'}><input id={`${fieldId}-path`} aria-describedby={`${fieldId}-path-description`} value={detail} onChange={e => setDetail(e.target.value)} className={fieldClass} placeholder={event === 'webhook' ? '/webhook/github' : '/tmp/nubols-trigger'} /></DocumentField>}
        {event === 'webhook' && <DocumentField htmlFor={`${fieldId}-secret`} title="HMAC secret" description="Secret or environment reference used to verify requests."><input id={`${fieldId}-secret`} aria-describedby={`${fieldId}-secret-description`} value={secret} onChange={e => setSecret(e.target.value)} className={fieldClass} placeholder="$GITHUB_WEBHOOK_SECRET" /></DocumentField>}
        {event === 'cron' && <div className="grid grid-cols-2 gap-3">
          <DocumentField htmlFor={`${fieldId}-interval`} title="Interval"><input id={`${fieldId}-interval`} value={every} onChange={e => setEvery(e.target.value)} className={fieldClass} placeholder="30m" /></DocumentField>
          <DocumentField htmlFor={`${fieldId}-time`} title="Time of day"><input id={`${fieldId}-time`} value={at} onChange={e => setAt(e.target.value)} className={fieldClass} placeholder="09:00" /></DocumentField>
        </div>}
        {event === 'telegram' && <DocumentField htmlFor={`${fieldId}-telegram`} title="Telegram token" description="Bot token or environment reference."><input id={`${fieldId}-telegram`} aria-describedby={`${fieldId}-telegram-description`} value={telegramToken} onChange={e => setTelegramToken(e.target.value)} className={fieldClass} placeholder="$TELEGRAM_BOT_TOKEN" /></DocumentField>}
        <DocumentField htmlFor={`${fieldId}-filter`} title="Payload filter" description="Optional JSON conditions for incoming events."><textarea id={`${fieldId}-filter`} aria-describedby={`${fieldId}-filter-description`} value={filterJson} onChange={e => setFilterJson(e.target.value)} className={cn(inputClass, 'min-h-20 font-mono leading-5')} placeholder={'{\n  "ref": "refs/heads/main"\n}'} /></DocumentField>
      </DocumentPanelGroup>
      <DocumentPanelGroup title="Sessions">
        <DocumentField title="Default session" description="Also fire this hook in the default session."><Checkbox appearance="field" checked={hookDefault} onChange={e => setHookDefault(e.target.checked)} label="Enabled" /></DocumentField>
      </DocumentPanelGroup>
    </DocumentPanel> : undefined}>
      <DocumentIdentity
        name={name}
        description={description}
        showDescription={tab === 'mcps' || tab === 'skills'}
        nameDisabled={Boolean(editing)}
        onNameChange={setName}
        onDescriptionChange={setDescription}
      />
      {editing && activeItem && <CapabilityStatus tab={tab} item={activeItem} />}

      {tab === 'mcps' ? <DocumentSection title="Connection">
        <div className="grid gap-x-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
          <DocumentField title="Transport">
            <ContextSelect appearance="row" value={transport} onChange={setTransport} ariaLabel="MCP transport" options={[{ value: 'http', label: 'HTTP', icon: <Globe2 size={14} /> }, { value: 'stdio', label: 'Local process', icon: <Terminal size={14} /> }]} contentWidth="w-52" side="bottom" />
          </DocumentField>
          <DocumentField htmlFor={`${fieldId}-connection`} title={transport === 'http' ? 'Server URL' : 'Launch command'}>
            <input id={`${fieldId}-connection`} value={detail} onChange={e => setDetail(e.target.value)} className={cn(fieldClass, 'font-mono')} placeholder={transport === 'http' ? 'https://example.com/mcp' : 'python3 .nubols/servers/example.py'} />
          </DocumentField>
        </div>
        <DocumentField htmlFor={`${fieldId}-options`} title={transport === 'http' ? 'HTTP headers' : 'Environment variables'} description="Optional JSON object passed to the connection.">
          <textarea id={`${fieldId}-options`} aria-describedby={`${fieldId}-options-description`} value={transport === 'http' ? headersJson : envJson} onChange={e => transport === 'http' ? setHeadersJson(e.target.value) : setEnvJson(e.target.value)} className={cn(inputClass, 'min-h-28 font-mono leading-5')} placeholder={transport === 'http' ? '{\n  "Authorization": "Bearer $TOKEN"\n}' : '{\n  "API_TOKEN": "$API_TOKEN"\n}'} />
        </DocumentField>
      </DocumentSection> : <>{tab === 'rules' && !editing && <DocumentSection title="Where it applies">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-64"><ContextSelect value={place} onChange={setPlace} ariaLabel="Where the rule applies" side="bottom" contentWidth="w-64" options={[
            { value: ALL_CHATS, label: 'All chats', icon: <MessagesSquare size={14} /> },
            // Two projects of the same name are told apart by their paths.
            ...folders.slice(0, 8).map(folder => ({ value: folder, icon: <Folder size={14} />,
              label: folders.some(other => other !== folder && projectDirectoryLabel(other) === projectDirectoryLabel(folder)) ? folder : projectDirectoryLabel(folder) })),
            { value: OTHER_FOLDER, label: 'Another folder…', icon: <FolderOpen size={14} /> },
          ]} /></div>
          {place === OTHER_FOLDER && <>
            <input value={otherFolder} onChange={e => setOtherFolder(e.target.value)} aria-label="Project folder" placeholder="/path/to/project" className={cn(fieldClass, 'min-w-0 flex-1 font-mono sm:max-w-md')} />
            {canBrowse && getRuntimeHostServices().chooseDirectory && <Button variant="secondary" onClick={() => {
              void getRuntimeHostServices().chooseDirectory!().then(path => { if (path) setOtherFolder(path) }).catch(error => setFeedback(error instanceof Error ? error.message : String(error)))
            }}><FolderOpen size={13} />Browse</Button>}
          </>}
        </div>
        {(place === ALL_CHATS ? rulesDirectory : newRuleFolder) && <p className="mt-2 text-ui-xs text-[var(--color-text-subtle)]">Saved as <span className="font-mono break-all">{newRuleFolder ? `${newRuleFolder.replace(/[\\/]+$/, '')}/.nubols/rules/` : rulesDirectory}{fileName(name) || 'title'}.md</span></p>}
      </DocumentSection>}<DocumentSection className="flex flex-1 flex-col" title={tab === 'hooks' || tab === 'commands' ? 'Prompt template' : tab === 'rules' ? 'Rule content' : 'Instructions'}>
        <DocumentBody
          value={content}
          onChange={event => setContent(event.target.value)}
          placeholder={tab === 'hooks' ? 'Describe what the agent should do when this hook runs.' : tab === 'commands' ? '---\ndescription: Review a file\n---\nReview $ARGUMENTS for bugs. Current changes:\n!`git diff --stat`' : tab === 'rules' ? 'Write the rule here.' : 'Describe how the agent should use this skill.'}
          className={cn(tab === 'commands' && 'font-mono')}
        />
      </DocumentSection></>}
      {!phone && remove}
    </DocumentLayout>
  </DocumentEditor>

  return <DocumentAsideContext.Provider value={slot}><div data-beside={inPanel ? 'panel' : undefined} data-workspace-surface={inPlace ? 'page' : 'shader'} className={cn('relative flex-1 h-full w-full min-w-0 overflow-hidden', inPlace && 'bg-[var(--color-surface-page)]')}>
    <div ref={scrollRef} className="caption-scroll-viewport h-full overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]"><ContentContainer asChild gutter="workspace" spacing="page" width="workspace"><motion.main
      key={inPlace ? `editor:${editing ?? 'new'}` : 'catalog'}
      initial={reduceMotion ? false : { opacity: 0, y: 6, filter: 'blur(2px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      <PageHeader
        title={inPlace
          ? title
          : 'Capabilities'}
        aside={inPlace ? undefined : machineMenu}
        description={inPlace ? undefined : 'Build the tools, knowledge, automation, and rules available to your agents.'}
        responsive={inPlace ? false : undefined}
        action={inPlace
          ? <div className="flex items-center gap-2">{save}<PageClose label="Close capability editor" onClick={closeEditor} /></div>
          : phone || locked || unreachable ? undefined : <Button variant="primary" onClick={beginNew} className="gap-1.5 pl-2"><Plus size={14} />{newLabel}</Button>}
      />

      {note}
      {!inPlace && unreachable && <div role="status" className="shader-legible text-ui-sm leading-5 text-[var(--color-text-secondary)]"><p>{unreachable}</p></div>}
      {!inPlace && !unreachable && <Tabs value={tab} onValueChange={value => switchTab(value as Tab)}>
        <TabsList aria-label="Capability type" variant="panel" size="default" className="mb-5">
          {tabs.map(item => <TabsTrigger key={item.id} value={item.id} className="border-[var(--color-surface-selected)] data-[state=active]:border-r-transparent">
            {item.icon}<span>{item.label}</span>
          </TabsTrigger>)}
        </TabsList>
      </Tabs>}

      {inPlace && editor}

      {!inPlace && !unreachable && <SkeletonWhen key={tab} loading={!catalogLoaded} delayMs={350} label={`Loading ${tab}`}><div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(items as Array<McpInfo | CapabilityFileInfo | HookInfo>).map((item, index) => <CapabilityCard key={`${tab}:${(item as CapabilityFileInfo).folder ?? ''}:${item.name}`} tab={tab} item={item} index={index} onClick={() => { void editItem(item) }} />)}
        {catalogLoaded && items.length === 0 && <EmptyState tab={tab} onCreate={locked ? undefined : beginNew} />}
      </div></SkeletonWhen>}
    </motion.main></ContentContainer></div>
    {phone && !locked && !unreachable && <PageNew label={newLabel} onClick={beginNew} />}
    {phone && <PhonePage open={creating} title={title} backLabel="Back to capabilities" under={scrollRef} onNew={locked || unreachable ? undefined : beginNew} unsaved={!locked && !saving && !loadingItem && hasChanges} onBack={closeEditor} className="pb-32" overlay={<>{save}{!locked && editing && <PageDelete title={`Delete ${editing}?`} description="Agents that use it go on without it." disabled={saving || loadingItem} onDelete={() => void removeCurrent(true)} />}</>}>
      {note}
      {editor}
      {feedback && <p className="mt-5 text-ui-sm text-[var(--color-status-danger)]">{feedback}</p>}
    </PhonePage>}
  </div>
  {!phone && !narrow && <DocumentAside open={inPanel} onSlot={setSlot} />}
  </DocumentAsideContext.Provider>
}

function CapabilityStatus({ tab, item }: { tab: Tab; item: McpInfo | CapabilityFileInfo | HookInfo }) {
  if (tab === 'mcps') {
    const mcp = item as McpInfo
    return <div className={statusClass}>
      <span><span className="text-white/65">Status</span> {mcp.loaded ? 'Connected' : (mcp.state ?? 'Configured')}</span>
      <span><span className="text-white/65">Tools</span> {mcp.tools ?? 0}</span>
      <span><span className="text-white/65">Generation</span> {mcp.generation ?? '—'}</span>
      <span><span className="text-white/65">Default</span> {mcp.excluded_by_default ? 'Excluded' : 'Enabled'}</span>
      {mcp.error && <span className="w-full text-[var(--color-status-danger)]">{mcp.error}</span>}
    </div>
  }
  if (tab === 'hooks') {
    const hook = item as HookInfo
    return <div className={statusClass}><span><span className="text-white/65">Event</span> {hook.event}</span><span><span className="text-white/65">Routing</span> {hook.default ? 'Agents + default session' : 'Assigned agents only'}</span><span>Runtime reload required after changes</span></div>
  }
  const file = item as CapabilityFileInfo
  return <div className={statusClass}><span><span className="text-white/65">Scope</span> {file.scope}</span>{file.source && <span className="min-w-0 truncate"><span className="text-white/65">Source</span> {file.source}</span>}</div>
}

/** About as long as each other: they take the same lines, so nothing moves between tabs. */
const emptyText: Record<Tab, string> = {
  mcps: 'Connect external tools and services, so agents can use them next to the built-in ones.',
  skills: 'Save a procedure, like a release checklist, that the agent loads only when it needs it.',
  commands: 'Save a prompt you use often, then send it by typing its name after a slash in any chat.',
  hooks: 'Start an agent from an event: a schedule, a file change, a webhook or a Telegram message.',
  rules: 'Write down what the agent should always know, like running the tests before finishing.',
}

/** Nothing of this kind yet. Not a card, so it can't pass for an item of the list. */
function EmptyState({ tab, onCreate }: { tab: Tab; onCreate?: () => void }) {
  const kind = capabilityMetadata[tab]
  const Icon = kind.icon
  const tile = 'ui-border-surface absolute rounded-2xl bg-[var(--color-surface-panel)]'
  return <div className="ui-border-surface col-span-full flex min-h-[min(24rem,55dvh)] flex-col items-center justify-center rounded-[var(--radius-surface)] bg-[color-mix(in_srgb,var(--color-surface-page)_30%,transparent)] px-5 py-8 text-center backdrop-blur-[var(--blur-glass)]">
    <div aria-hidden="true" className="relative h-20 w-40">
      <span className={cn(tile, 'left-3 top-4 size-14 -rotate-12 opacity-80')} />
      <span className={cn(tile, 'right-3 top-4 size-14 rotate-12 opacity-80')} />
      <span style={surfaceShadow} className={cn(tile, 'left-1/2 top-0 flex size-[4.5rem] -translate-x-1/2 items-center justify-center text-[var(--color-text-primary)]')}><Icon size={28} strokeWidth={1.5} /></span>
    </div>
    <div className="shader-legible mt-5 max-w-64 sm:max-w-sm">
      <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">No {tab === 'mcps' ? 'MCPs' : tab} yet</h2>
      <p className="mt-2 min-h-[3lh] text-balance text-ui-sm leading-relaxed text-[var(--color-text-muted)] sm:min-h-[2lh]">{emptyText[tab]}</p>
    </div>
    {onCreate && <Button variant="secondary" onClick={onCreate} className="ui-border-surface mt-5 gap-1.5 bg-[var(--color-surface-raised)] text-[var(--color-text-primary)]"><Plus size={14} />New {kind.singular}</Button>}
  </div>
}

function CapabilityCard({ tab, item, index, onClick }: { tab: Tab; item: McpInfo | CapabilityFileInfo | HookInfo; index: number; onClick: () => void }) {
  const reduceMotion = useReducedMotion()
  const description = tab === 'mcps' ? ((item as McpInfo).description || 'External tool connection.') : tab === 'hooks' ? ((item as HookInfo).prompt || 'Automated event trigger.') : ((item as CapabilityFileInfo).description || `${tabs.find(value => value.id === tab)?.detail}.`)
  const badge = tab === 'mcps' ? (item as McpInfo).transport : tab === 'hooks' ? (item as HookInfo).event : (item as CapabilityFileInfo).folder ? projectDirectoryLabel((item as CapabilityFileInfo).folder!) : (item as CapabilityFileInfo).scope
  const icon = tabs.find(value => value.id === tab)?.icon
  const status = tab === 'mcps'
    ? ((item as McpInfo).loaded ? 'Connected' : ((item as McpInfo).state || 'Configured'))
    : tab === 'hooks'
      ? ((item as HookInfo).default ? 'Default session' : 'Agent routed')
      : ((item as CapabilityFileInfo).scope || 'Available')
  return <motion.article
    initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.985, filter: 'blur(3px)' }}
    animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
    transition={reduceMotion ? { duration: 0 } : { duration: 0.42, delay: Math.min(index, 8) * 0.045, ease: [0.22, 1, 0.36, 1] }}
    style={surfaceShadow} role="button" tabIndex={0} onClick={onClick} onKeyDown={event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        onClick()
      }
    }} className="ui-border-surface min-h-[164px] cursor-pointer rounded-[var(--radius-surface)] bg-[var(--color-surface-panel)] p-4 transition-colors hover:bg-[var(--color-surface-raised)] focus-visible:[outline:var(--focus-ring-width-strong)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-2">
    <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-2"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-white/[0.07] text-white/55">{icon}</div><h2 className="truncate text-ui-lg font-semibold text-white/85">{item.name}</h2></div><MetadataChip className="uppercase">{badge}</MetadataChip></div>
    <p className="mt-4 line-clamp-3 min-h-[54px] text-ui-sm leading-relaxed text-white/48">{description}</p>
    <div className="mt-3 flex flex-wrap items-center gap-2 text-ui-2xs text-[var(--color-status-success)]"><span className="inline-flex items-center gap-1"><CheckCircle2 size={11} />{status}</span>{tab === 'mcps' && (item as McpInfo).tools !== undefined && <span className="text-white/35">{(item as McpInfo).tools} tools</span>}{tab === 'mcps' && (item as McpInfo).excluded_by_default && <span className="text-white/35">Excluded by default</span>}</div>
  </motion.article>
}
