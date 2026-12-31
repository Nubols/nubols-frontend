import * as DialogPrimitive from '@radix-ui/react-dialog'
import { keepUnchanged } from '#nubols/lib/keepUnchanged'
import { AgentCatalogContext } from '#nubols/hooks/agentCatalog'
import { SettingsPage } from '#nubols/components/ui/settings-layout'
import { DashboardMachinesContext, UsageRequestContext } from '../../dashboard/dashboardRequest'
import type { HoverMenuItem } from '#nubols/components/ui/hover-menu'
import { lazy, Suspense, useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion'
import { Gauge, Laptop, MessageSquare, Palette, PlugZap, Settings, Settings2, Smartphone } from 'lucide-react'
import { Sidebar } from '#nubols/components/layout/Sidebar'
import { usePhone } from '#nubols/hooks/usePhone'
import { SidebarLayout } from '#nubols/components/layout/SidebarLayout'
import { ChatPanel } from '#nubols/components/layout/ChatPanel'
import { WorkbenchMenu, type WorkbenchView } from '#nubols/components/workspace/WorkbenchMenu'
import { ContextMenuHost } from '#nubols/components/workspace/ContextMenuHost'
import type { FileOpenRequest } from '#nubols/lib/fileLinks'
import { SearchView } from '#nubols/components/layout/SearchView'
import { setAddedProviders } from '../ui/model-icon-presentation'
import { ProviderSettings, type ProviderSettingsProps } from '#nubols/components/workspace/ProviderSettings'
import { AppearanceSettings } from '#nubols/components/workspace/AppearanceSettings'
import { WelcomeSetup } from './WelcomeSetup'
import { ModelCatalogContext, ModelCatalogPendingContext, ProviderConfigurationContext, UnavailableProvidersContext, configuredModels, unavailableProviders } from '#nubols/lib/providerConfigurationContext'
import { getRuntimeHostServices } from '../../runtime/hostServices'
import { LocalSettings } from './LocalSettings'
import { nameComputer } from '../../lib/phoneAccess'
import { RemoteControlsSettings } from './RemoteControlsSettings'
import { EMPTY_PROFILE, readLocalProfile, saveLocalProfile, startFolder, type LocalProfile } from '../../lib/localProfile'
import { AGENTS_KEY, DEFAULTS_KEY, isAgentList, isDefaults, isModelCatalog, MODELS_KEY } from '#nubols/lib/machineSettings'
import { recall, remember } from '#nubols/lib/remembered'
import { readModelCatalogCache, saveModelCatalogCache } from '../../lib/modelCatalogCache'
import { CONNECT_GROUP } from './MachinesSettings'
import { MachineAgents, MachineCapabilities } from './MachinePages'
import { MachineMenu, type SettingsMachine } from './SettingsMachines'
import { usePreloadedMachines, useRemoteControls } from '#nubols/hooks/useMachineSettings'
import { SettingsTitleContext } from '#nubols/lib/settingsTitle'
import { rememberOwnMachine } from '#nubols/lib/machineLook'
import { inheritedEffort, inheritedModel } from '#nubols/lib/inheritedDefaults'
import { PROVIDERS_DESCRIPTION } from '#nubols/lib/settingsText'
import { OtherMachineSettings } from './OtherMachineSettings'
import { SettingsShell, type SettingsSection } from '#nubols/components/workspace/SettingsShell'
import { useChats } from '#nubols/hooks/useChats'
import { WindowDragStrip } from '#nubols/components/ui/window-drag-strip'
import { keepOpenForWindow } from '#nubols/lib/windowChrome'
import { SHEET_EASE, SHEET_MS } from '#nubols/lib/sheet'
import { MODAL_BACKDROP } from '#nubols/lib/renderer'
import { useChat, type ChatMessage } from '#nubols/hooks/useChat'
import { recallSettings, rememberSettings, sessionSecurityOverride, settingsFromSession, type SessionSettings } from '#nubols/lib/sessionSettings'
import { fetchChat, forkChat } from '#nubols/lib/api'
import { useRemembered } from '#nubols/hooks/useRemembered'
import { persistRemembered } from '#nubols/lib/remembered'
import { preloadProviders } from '#nubols/lib/providerStatus'
import { configureRuntimeTransport, setRuntimeSide, startChat, enqueueMessage, fetchAgents, fetchRuntimeDefaults, fetchWorkspaceRoot, saveRuntimeDefaults, fetchMcps, fetchModels, fetchSession, setSessionAgent, setSessionCwd, setSessionModel, setSessionReasoningEffort, setSessionSecurityMode, type AgentInfo, type McpInfo, type ModelInfo, type ReasoningEffort, type ReasoningEffortChoice, type SecurityMode, type SessionInfo, type TerminalItem } from '#nubols/lib/api'
import type { AgentTerminalRequest } from '#nubols/lib/agentTerminal'
import { terminalLabel } from '#nubols/lib/runningTerminals'
import type { ReviewChangeSelectionRequest } from '#nubols/lib/turnWorkspaceChanges'
import { workspaceRefreshRevision } from '#nubols/lib/reviewTurns'
import { preventIosInputZoom } from '#nubols/lib/iosInputZoom'
import { createHttpRuntimeTransport, type RuntimeTransport } from '#nubols/runtime/transport'
import { FileLinkContext, WorkspacePathContext } from '#nubols/lib/fileLinks'
import { settleViewport } from '#nubols/lib/iosViewport'
import { workspaceFileLink } from '#nubols/lib/workspacePath'
import { runsIn, wslPlace } from '#nubols/lib/wslFolder'
import { useWaitingStarts } from '#nubols/hooks/useWaitingStarts'
import { useRuntimeHost } from '#nubols/hooks/useRuntimePlace'
import { useWslSetup } from '#nubols/hooks/useWslSetup'

const WorkspaceWorkbench = lazy(() => import('#nubols/components/workspace/Workbench')
  .then(module => ({ default: module.WorkspaceWorkbench })))
const BUILT_IN_SECTIONS = ['general', 'providers', 'models', 'appearance']
/** Pages with a machine's own settings. */
const MACHINE_SECTIONS = ['general', 'providers', 'models', 'remote-controls']
const isText = (value: unknown): value is string => typeof value === 'string'
const EMPTY_NAVIGATION: RuntimeNavigationItem[] = []
const NO_SECTIONS: NonNullable<RuntimeWorkspaceProps['additionalSettingsSections']> = []
const NO_MACHINES: SettingsMachine[] = []
const NO_MENU_ITEMS: RuntimeIdentityMenuItem[] = []

function settingsFocusTarget(): HTMLElement | null {
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const popover = active?.closest('[role="dialog"]')
  // A settings menu item disappears with its popover; return to its trigger instead.
  return (popover?.id ? document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(popover.id)}"]`) : null) ?? active
}

/** How many chats, from the top of the list, have their settings loaded ahead. */
const SETTINGS_PREFETCH = 16

function generateChatName() {
  const suffix = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(16).slice(2, 10)
  return `chat-${Date.now()}-${suffix}`
}

function inheritedSecurityMode(agents: AgentInfo[], agentName: string | null): SecurityMode {
  const selected = agents.find(agent => agent.name === (agentName ?? 'Default'))
  const globalDefault = agents.find(agent => agent.name === 'Default')
  return selected?.security_mode ?? globalDefault?.security_mode ?? 'default'
}

export interface RuntimeNavigationItem {
  id: string
  label: string
  icon: ReactNode
  active?: boolean
  /** Whether this host-owned view exposes the shared Nubols shader. */
  background?: 'shader' | 'plain'
  /** Keep host-owned content mounted while another workspace view is active. */
  keepMounted?: boolean
  /** Show this host view in the workspace workbench menu instead of the left navigation. */
  rightPanel?: boolean
  onSelect: () => void
  /**
   * Optional host-owned view rendered inside the shared runtime shell.
   * Runtime navigation and sessions remain owned by RuntimeWorkspace.
   */
  content?: ReactNode | ((controls: {
    close: () => void
    active: boolean
    openChat: (name: string) => void
    newChat: () => void
    /** The terminal panel only: the agent terminal last asked for (see connectAgentTerminal). */
    agentTerminal?: AgentTerminalRequest | null
  }) => ReactNode)
}

/**
 * An account menu entry. Hosts add their own (Desktop: Updates; Cloud:
 * organizations, log out). An entry acts on click, or opens a `submenu` or
 * `panel` to the right on hover.
 */
export type RuntimeIdentityMenuItem = HoverMenuItem & {
  /** It changes the page, so a phone's sidebar closes to show it. The rest opens over the sidebar. */
  opensPage?: boolean
}

export type RuntimeWorkspaceView = 'sessions' | 'agents' | 'connections' | 'search'

export interface RuntimeSettingsSection extends SettingsSection {
  /** A function gets the phone controls to place, or null where a phone cannot connect. */
  content: ReactNode
  /** Adds an account menu entry with this label, below Settings, that opens the section. */
  accountMenuLabel?: string
  /** Loads what the section shows, before it is opened. With `onlyMissing`, only what was never loaded. */
  preload?: (onlyMissing: boolean) => void
}

export interface RuntimeWorkspaceProps {
  runtimeDirectory?: import('../layout/RuntimeSessions').RuntimeDirectory
  /** The host's Cloud sign-in, so the phone controls can list this computer there. */
  phoneAccount?: import('../../lib/phoneAccess').PhoneAccount
  /** Signs this app in to Nubols Cloud; the welcome setup offers it while it is not. */
  onCloudLogin?: () => void
  providerHostServices?: ProviderSettingsProps['providerHostServices']
  /** Runtime storage location; does not change authentication or permissions. */
  environment?: 'local' | 'remote'
  /** Host-scoped browser preferences. Credentials never belong in this storage. */
  profileStorage?: Pick<Storage, 'getItem' | 'setItem'>
  /** Host-owned settings alongside the built-in runtime controls. */
  additionalSettingsSections?: RuntimeSettingsSection[]
  /** Initial settings surface for controlled hosts and previews. */
  initialSettingsSection?: string
  /** Something the host says over the pages, under the phone's sidebar, tools and Settings. It places itself. */
  notification?: ReactNode
  /** Opens Settings at this section. Pass a new object to open it again. */
  settingsRequest?: { section: string; /** Whose settings; the current machine's otherwise. */ machine?: string } | null
  /** What Settings shows now, as a request that opens it there again; null while closed. */
  onSettingsShown?: (at: { section: string; machine?: string } | null) => void
  enableWelcome?: boolean
  transport?: RuntimeTransport
  /** @deprecated Prefer an explicit transport. Kept for standalone embedders. */
  runtimeBaseUrl?: string
  /** Increment after host-managed credentials or catalogs change. */
  catalogRevision?: number
  brandLabel?: string
  identityLabel?: string
  identityInitial?: string
  identityMenuItems?: RuntimeIdentityMenuItem[]
  onBrandSelect?: () => void
  /** Replaces the approval buttons when this device may not approve. */
  approvalNote?: string
  externalNavigation?: RuntimeNavigationItem[]
  /** Initial view used by deterministic previews and controlled embedders. */
  initialView?: RuntimeWorkspaceView
  /** Initial session used by deterministic previews and controlled embedders. */
  initialChat?: string | null
  /** Start a new session in this folder, as after picking one of another machine's. */
  initialFolder?: string | null
  /** Open the agent configuration surface on first render. */
  initialAgentBuilder?: boolean
  /** Open the delete confirmation for this session on first render. */
  initialDeleteChat?: string | null
  /** Initial workbench surface used by deterministic previews. */
  initialWorkbenchView?: WorkbenchView | null
  /** Let the host hide its page shader while the workspace is on an opaque view. */
  onBackgroundVisibilityChange?: (visible: boolean) => void
  /** Host title bar can render the workbench toggle instead of the in-panel button. */
  onWorkspaceToolsChange?: (controls: { open: boolean; toggle: () => void } | null) => void
}

// The message box rises once, when the app opens; a change of machine makes
// this workspace anew, and it must stay put.
let workspaceEntered = false

export default function WorkspaceApp({
  providerHostServices,
  enableWelcome = false,
  environment = 'local',
  profileStorage,
  additionalSettingsSections = NO_SECTIONS,
  initialSettingsSection,
  notification,
  settingsRequest = null,
  onSettingsShown,
  transport,
  runtimeBaseUrl,
  catalogRevision = 0,
  brandLabel = 'Nubols',
  identityLabel = 'Local workspace',
  identityInitial = 'L',
  identityMenuItems = NO_MENU_ITEMS,
  onBrandSelect,
  approvalNote,
  externalNavigation = EMPTY_NAVIGATION,
  initialView = 'sessions',
  initialChat = null,
  initialFolder = null,
  runtimeDirectory,
  phoneAccount,
  onCloudLogin,
  initialAgentBuilder = false,
  initialDeleteChat = null,
  initialWorkbenchView = null,
  onBackgroundVisibilityChange,
  onWorkspaceToolsChange,
}: RuntimeWorkspaceProps) {
  const validWorkbenchViews: WorkbenchView[] = ['system-prompt', 'terminal', 'review', 'files']
  const initialWorkbench = validWorkbenchViews.includes(initialWorkbenchView as WorkbenchView)
    ? initialWorkbenchView as WorkbenchView
    : null
  const activeTransport = useMemo(
    () => transport ?? createHttpRuntimeTransport(runtimeBaseUrl ?? '/api'),
    [transport, runtimeBaseUrl],
  )
  configureRuntimeTransport(activeTransport)
  // A host that supplies storage scopes it to this user and workspace.
  if (profileStorage) persistRemembered(activeTransport, profileStorage)
  // Desktop remounts this workspace when switching runtimes. An old request
  // may finish after the next workspace has installed its transport.
  const owner = useRef<RuntimeTransport | null>(null)
  useLayoutEffect(() => {
    owner.current = activeTransport
    return () => { owner.current = null }
  }, [activeTransport])
  const preferences = profileStorage ?? getRuntimeHostServices().preferences
  // The default model and effort live in the runtime (shared with /config and
  // the Default agent); this device keeps only its name and workspace.
  const [profile, setProfile] = useState<LocalProfile>(() => {
    try { return { ...readLocalProfile(preferences), defaultModel: '', defaultEffort: null } } catch { return { ...EMPTY_PROFILE } }
  })
  const [welcomeOpen, setWelcomeOpen] = useState(() => enableWelcome && !profile.welcomeComplete)

  const { connection, status: runtimeStatus, chats, loading: chatsLoading, refresh: refreshChats, remove, removeMany, add, toggleHooks, rename: renameChat, pin: pinChat, markRead, order: sidebarOrder, reorder: reorderSidebar, move: moveChat, noteTerminals } = useChats(undefined, runtimeDirectory?.id)
  const [activeChat, setActiveChat]       = useState<string | null>(initialChat)
  // Switching runtime mounts this workspace again with a chat already open.
  const [first] = useState(() => initialChat ? recallSettings(activeTransport, initialChat) : undefined)
  const [selectedAgent, setSelectedAgent] = useState<string | null>(first?.agent ?? null)
  const [sessionSecurityMode, setSecurityMode]   = useState<SecurityMode>(first?.securityMode ?? 'default')
  const [securityModeOverride, setSecurityModeOverride] = useState<SecurityMode | null>(first?.securityModeOverride ?? null)
  const [sessionInfo, setSessionInfo]     = useState<SessionInfo | null>(first?.session ?? null)
  // The chat whose settings the composer shows. Until they are known, its
  // controls stay hidden instead of showing the previous chat's.
  const [settingsChat, setSettingsChat]   = useState<string | null>(first ? initialChat : null)
  const [pendingCwd, setPendingCwd]       = useState(first?.cwd ?? initialFolder ?? startFolder(profile, environment))
  const [sessionReasoningEffort, setReasoningEffort] = useState<ReasoningEffort>(first?.reasoningEffort ?? profile.defaultEffort ?? 'medium')
  const [reasoningEffortOverride, setReasoningEffortOverride] = useState<ReasoningEffort | null>(first ? first.reasoningEffortOverride : profile.defaultEffort)
  const [sessionModel, setModel]                   = useState(first?.model ?? profile.defaultModel)
  const [chosenModel, setModelOverride]   = useState<string | null>(first ? first.modelOverride : profile.defaultModel || null)
  // What this machine answered before: going back to it starts there.
  const [known] = useState(() => ({
    catalog: recall(activeTransport, MODELS_KEY, isModelCatalog),
    agents: recall(activeTransport, AGENTS_KEY, isAgentList),
    defaults: recall(activeTransport, DEFAULTS_KEY, isDefaults),
  }))
  // Until the runtime answers, show the models and default this host saw last.
  const [cachedCatalog] = useState(() => readModelCatalogCache(preferences))
  const [ownModels, setModels]                 = useState<ModelInfo[]>(() => known.catalog ? configuredModels(known.catalog) : cachedCatalog.models)
  const [catalogDefaultModel, setCatalogDefaultModel] = useState(known.catalog?.default_model ?? cachedCatalog.defaultModel)
  const [catalogLoaded, setCatalogLoaded]   = useState(Boolean(known.catalog))
  const [savedAgents, setAgents]          = useState<AgentInfo[]>(known.agents ?? [])
  // A Default agent without a model of its own runs with the catalog's.
  // On Windows a session can run in WSL, with the models usable there.
  const host = useRuntimeHost(activeTransport, connection === 'online')
  const openChat = activeChat ? chats.find(chat => chat.name === activeChat) : undefined
  const side = activeChat ? sessionInfo?.wsl ?? openChat?.wsl : runsIn(pendingCwd, host)
  useLayoutEffect(() => { setRuntimeSide(side) }, [side, activeTransport])
  const { setup: sideSetup, opening: openingSide } = useWslSetup(activeTransport, side)
  const models = sideSetup?.models ?? ownModels
  const agents = useMemo(() => savedAgents.map(agent => agent.name === 'Default' && !agent.model
    ? { ...agent, model: (sideSetup ? sideSetup.defaultModel : catalogDefaultModel) || undefined } : agent), [sideSetup, savedAgents, catalogDefaultModel])
  // A new session keeps only the choices that exist there.
  const modelOverride = !activeChat && sideSetup && chosenModel && !sideSetup.models.some(item => item.slug === chosenModel) ? null : chosenModel
  const [agentsLoaded, setAgentsLoaded]   = useState(Boolean(known.agents))
  // The runtime's subagents setting (off by default); null until loaded.
  const [subagents, setSubagents] = useState<boolean | null>(known.defaults ? known.defaults.subagents ?? false : null)
  // The runtime's hide_thinking setting; null until loaded.
  const [hideThinking, setHideThinking] = useState<boolean | null>(known.defaults ? known.defaults.hide_thinking ?? false : null)
  // The runtime's send_message setting (off by default); null until loaded.
  const [sendMessages, setSendMessages] = useState<boolean | null>(known.defaults ? known.defaults.send_message ?? false : null)
  const [mcps, setMcps]                   = useState<McpInfo[]>([])
  const [activeView, setActiveView]       = useState<RuntimeWorkspaceView>(initialView)
  const [activeExternalView, setActiveExternalView] = useState<string | null>(null)
  const [activeWorkbenchView, setActiveWorkbenchView] = useState<WorkbenchView | null>(initialWorkbench)
  const [workbenchTabs, setWorkbenchTabs] = useState<WorkbenchView[]>(() => initialWorkbench ? [initialWorkbench] : [])
  const [workbenchOpen, setWorkbenchOpen] = useState(Boolean(initialWorkbench))
  const [reviewSelectionRequest, setReviewSelectionRequest] = useState<ReviewChangeSelectionRequest | null>(null)
  const [mountedExternalViews, setMountedExternalViews] = useState<Set<string>>(
    () => new Set(),
  )
  const [settingsOpen, setSettingsOpen] = useState(Boolean(initialSettingsSection))
  // Open from the start, as after switching machine in Settings: it is simply there still.
  const [settingsKept, setSettingsKept] = useState(Boolean(settingsRequest))
  /** On a phone: the list of sections, before one is chosen. */
  const [settingsListed, setSettingsListed] = useState(false)
  const changeSettingsOpen = useCallback((open: boolean) => { setSettingsKept(false); setSettingsOpen(open) }, [])
  // Open, or still sliding away.
  const [settingsLeaving, setSettingsLeaving] = useState(false)
  if (settingsOpen && !settingsLeaving) setSettingsLeaving(true)
  const closeSettings = useCallback(() => changeSettingsOpen(false), [changeSettingsOpen])
  const showSettingsList = useCallback(() => setSettingsListed(true), [])
  const settingsOpener = useRef<HTMLElement | null>(null)
  const [settingsSection, setSettingsSection] = useState(initialSettingsSection ?? 'providers')
  // Settings pages load before they are shown: whatever is still missing when
  // the workspace starts, and everything again when Settings opens.
  const settingsSectionsRef = useRef(additionalSettingsSections)
  const preloadMachine = useRef(runtimeDirectory?.machines?.find(item => item.id === runtimeDirectory.id)?.preload)
  useLayoutEffect(() => {
    settingsSectionsRef.current = additionalSettingsSections
    preloadMachine.current = runtimeDirectory?.machines?.find(item => item.id === runtimeDirectory.id)?.preload
  })
  useEffect(() => {
    void preloadProviders(activeTransport, !settingsOpen)
    for (const section of settingsSectionsRef.current) section.preload?.(!settingsOpen)
    preloadMachine.current?.(!settingsOpen)
  }, [activeTransport, settingsOpen])
  usePreloadedMachines(runtimeDirectory?.machines ?? NO_MACHINES, runtimeDirectory?.id, settingsOpen)
  // Whose settings are shown; the machine in use until another one is chosen.
  const [settingsMachineId, setSettingsMachineId] = useState<string | null>(settingsRequest?.machine ?? null)
  const [runtimeFolder, setRuntimeFolder] = useRemembered<string | undefined, string>(activeTransport, 'workspace-folder', undefined, isText, true)
  useEffect(() => {
    if (!settingsOpen && runtimeFolder) return
    let current = true
    void fetchWorkspaceRoot().then(root => { if (current) setRuntimeFolder(root) })
      .catch(() => { /* older or offline runtimes: the setting shows what is known */ })
    return () => { current = false }
  }, [settingsOpen, runtimeFolder, activeTransport, setRuntimeFolder])
  const [entered, setEntered] = useState(workspaceEntered)
  const newChatRef = useRef<string | null>(null)
  const reviewSelectionRequestIdRef = useRef(0)
  const activeChatRef = useRef(activeChat)
  useLayoutEffect(() => { activeChatRef.current = activeChat }, [activeChat])

  const handleCommandResult = useCallback((name: string, command: string) => {
    if (command !== 'security' || activeChatRef.current !== name) return
    void fetchSession(name).then(session => {
      if (activeChatRef.current !== name) return
      setSessionInfo(session)
      setSecurityMode(session.security_mode ?? 'default')
      setSecurityModeOverride(sessionSecurityOverride(session))
    }).catch(() => { /* keep the last known mode while offline */ })
  }, [])

  const activeRun = chats.find(chat => chat.name === activeChat)?.run ?? null
  const activeChatSession = chats.find(chat => chat.name === activeChat) ?? null
  // The open chat is read once the user can see it: not behind another view,
  // nor while the app is hidden.
  const unreadOnScreen = activeExternalView === null && activeChatSession?.unread ? activeChatSession.name : null
  useEffect(() => {
    if (!unreadOnScreen) return
    const read = () => { if (document.visibilityState === 'visible') void markRead(unreadOnScreen).catch(() => {}) }
    read()
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [unreadOnScreen, markRead])
  const { messages, rows: messageRows, older: olderMessages, synced, loading, streaming, busy, queue, terminals, terminalsKnown, pendingInput, send, abort, respond, steerQueued, takeBackQueued, stopTerminal } = useChat(activeChat, activeRun, handleCommandResult, runtimeDirectory?.id)
  // An agent terminal the user asked to see; the host's terminal panel opens it as a tab.
  const [agentTerminal, setAgentTerminal] = useState<AgentTerminalRequest | null>(null)
  const agentTerminalIdRef = useRef(0)
  // The open chat's terminals arrive live; the sidebar keeps its spinner while one runs.
  const runningTerminals = terminals.length > 0
  useEffect(() => {
    if (activeChat && terminalsKnown) noteTerminals(activeChat, runningTerminals)
  }, [activeChat, terminalsKnown, runningTerminals, noteTerminals])
  const reviewRevision = workspaceRefreshRevision(messages)

  const refreshAgents = useCallback(async () => {
    try {
      const next = await fetchAgents()
      remember(activeTransport, AGENTS_KEY, next)
      setAgents(previous => keepUnchanged(previous, next))
      // A chat whose agent was deleted goes on with Default.
      setSelectedAgent(current => next.some(agent => agent.name === current) ? current : null)
    } catch { /* keep the last known catalog */ }
  }, [activeTransport])

  // A reply may have created, changed or deleted agents.
  useEffect(() => {
    if (!streaming) return
    return () => { void refreshAgents() }
  }, [streaming, refreshAgents])

  const refreshMcps = useCallback(async () => {
    try { setMcps(await fetchMcps()) } catch { /* keep the last known catalog */ }
  }, [])

  const [unavailable, setUnavailable] = useState<ReadonlyMap<string, string>>(() => known.catalog ? unavailableProviders(known.catalog) : new Map())
  const refreshModels = useCallback(async () => {
    try {
      const catalog = await fetchModels()
      remember(activeTransport, MODELS_KEY, catalog)
      setAddedProviders(catalog.providers ?? [])
      setUnavailable(unavailableProviders(catalog))
      setModels(configuredModels(catalog))
      setCatalogDefaultModel(catalog.default_model ?? '')
      setCatalogLoaded(true)
    } catch { /* keep the last known catalog */ }
  }, [activeTransport])

  const availability = useMemo(() => ({ reasons: unavailable, refresh: () => { void refreshModels() } }), [unavailable, refreshModels])

  // Focusing a small field on iOS would zoom the page in and leave it there.
  useEffect(() => preventIosInputZoom(), [])

  // While the workspace is shown its panes scroll, never the page (see index.css).
  useEffect(() => {
    const root = document.documentElement
    root.dataset.runtimeWorkspace = ''
    return () => { delete root.dataset.runtimeWorkspace }
  }, [])

  useEffect(() => {
    let active = true
    void fetchAgents().then(next => { remember(activeTransport, AGENTS_KEY, next); if (active) setAgents(previous => keepUnchanged(previous, next)) }).catch(() => {}).finally(() => { if (active) setAgentsLoaded(true) })
    void fetchMcps().then(next => { if (active) setMcps(next) }).catch(() => {})
    void fetchRuntimeDefaults().then(defaults => {
      remember(activeTransport, DEFAULTS_KEY, defaults)
      if (!active) return
      setSubagents(defaults.subagents ?? false)
      setSendMessages(defaults.send_message ?? false)
      setHideThinking(defaults.hide_thinking ?? false)
    }).catch(() => {})
    void fetchModels().then(catalog => {
      remember(activeTransport, MODELS_KEY, catalog)
      if (!active) return
      setAddedProviders(catalog.providers ?? [])
      setUnavailable(unavailableProviders(catalog))
      setModels(configuredModels(catalog))
      setCatalogDefaultModel(catalog.default_model ?? '')
      setCatalogLoaded(true)
    }).catch(() => {})
    return () => { active = false }
  }, [catalogRevision, activeTransport])

  const reasoningEffort = !activeChat && reasoningEffortOverride === null
    ? inheritedEffort(agents, selectedAgent) : sessionReasoningEffort
  const model = !activeChat && modelOverride === null
    ? inheritedModel(agents, selectedAgent) || catalogDefaultModel : sessionModel

  // Remember the answered catalog and its default model for the next start.
  // The default comes from the catalog itself, so it does not depend on
  // whether /agents or /models answered first.
  useEffect(() => {
    if (catalogLoaded && ownModels.length) saveModelCatalogCache(preferences, { models: ownModels, defaultModel: catalogDefaultModel })
  }, [catalogLoaded, ownModels, catalogDefaultModel, preferences])
  const sandboxProblem = side ? undefined : host.sandboxProblem
  /** What a new chat is told to use: what was chosen, or Default where its agent's Sandbox cannot run. */
  const newChatSecurity = useCallback((agent: string | null) => securityModeOverride
    ?? (sandboxProblem && inheritedSecurityMode(agents, agent) === 'sandbox' ? 'default' : null), [agents, sandboxProblem, securityModeOverride])
  const securityMode = !activeChat && securityModeOverride === null
    ? newChatSecurity(selectedAgent) ?? inheritedSecurityMode(agents, selectedAgent) : sessionSecurityMode

  const applySettings = useCallback((chat: string, settings: SessionSettings) => {
    setSettingsChat(chat)
    setSessionInfo(settings.session)
    setSelectedAgent(settings.agent)
    setPendingCwd(settings.cwd)
    setSecurityMode(settings.securityMode)
    setSecurityModeOverride(settings.securityModeOverride)
    setReasoningEffort(settings.reasoningEffort)
    setReasoningEffortOverride(settings.reasoningEffortOverride)
    setModel(settings.model)
    setModelOverride(settings.modelOverride)
  }, [])
  const offline = connection === 'offline'
  useEffect(() => settleViewport(), [])
  useEffect(() => {
    if (!activeChat) return
    if (newChatRef.current === activeChat) {
      newChatRef.current = null
      return
    }
    let active = true
    let retry: number | undefined
    const load = (failures: number) => {
      void fetchSession(activeChat)
        .then(session => { if (active) applySettings(activeChat, settingsFromSession(session)) })
        // One lost request must not leave the composer without its controls.
        .catch(() => { if (active) retry = window.setTimeout(() => load(failures + 1), Math.min(8000, 500 * 2 ** failures)) })
    }
    load(0)
    return () => { active = false; window.clearTimeout(retry) }
  }, [activeChat, applySettings, offline])

  // Kept as they change, so coming back to the chat shows them at once.
  useEffect(() => {
    if (!activeChat || settingsChat !== activeChat) return
    rememberSettings(activeTransport, activeChat, {
      session: sessionInfo, agent: selectedAgent, cwd: pendingCwd, securityMode: sessionSecurityMode, securityModeOverride,
      reasoningEffort: sessionReasoningEffort, reasoningEffortOverride, model: sessionModel, modelOverride,
    })
  }, [activeTransport, activeChat, settingsChat, sessionInfo, selectedAgent, pendingCwd, sessionSecurityMode, securityModeOverride,
    sessionReasoningEffort, reasoningEffortOverride, sessionModel, modelOverride])

  // The chats most likely to be opened next are ready before the first click.
  const prefetched = useRef(new Set<string>())
  useEffect(() => {
    if (chatsLoading || offline) return
    let active = true
    const timer = window.setTimeout(() => void (async () => {
      for (const { name } of chats.slice(0, SETTINGS_PREFETCH)) {
        if (!active) return
        if (prefetched.current.has(name) || recallSettings(activeTransport, name)) continue
        prefetched.current.add(name)
        const session = await fetchSession(name).catch(() => null)
        if (!session) prefetched.current.delete(name)
        else if (!recallSettings(activeTransport, name)) rememberSettings(activeTransport, name, settingsFromSession(session))
      }
    })(), 400)
    return () => { active = false; window.clearTimeout(timer) }
  }, [activeTransport, chats, chatsLoading, offline])

  // ── Navigation ────────────────────────────────────────────────────────────────

  const handleNew = useCallback(() => {
    setActiveExternalView(null)
    setActiveView('sessions')
    setActiveChat(null)
    setSelectedAgent(null)
    setSecurityMode(inheritedSecurityMode(agents, null))
    setSecurityModeOverride(null)
    setSessionInfo(null)
    setPendingCwd(startFolder(profile, environment))
    setReasoningEffortOverride(profile.defaultEffort)
    setReasoningEffort(profile.defaultEffort ?? inheritedEffort(agents, null))
    setModelOverride(profile.defaultModel || null)
    setModel(profile.defaultModel || inheritedModel(agents, null))
  }, [agents, profile, environment])

  const handleSelect = useCallback((name: string) => {
    setActiveExternalView(null)
    newChatRef.current = null
    const selected = chats.find(chat => chat.name === name)
    setActiveView('sessions')
    setActiveChat(name)
    const known = recallSettings(activeTransport, name)
    if (known) applySettings(name, known)
    else {
      setSettingsChat(null)
      setSelectedAgent(selected?.agent ?? null)
      setSessionInfo(null)
    }
    // The sidebar's folder is the newer one if the chat was moved from there.
    setPendingCwd(selected?.cwd ?? selected?.workspace_root ?? known?.cwd ?? '.')
  }, [activeTransport, applySettings, chats])

  const handleNewInProject = useCallback((path: string) => {
    handleNew()
    setPendingCwd(path)
  }, [handleNew])

  const handleForkMessage = useCallback(async (message: ChatMessage) => {
    if (!activeChat) return
    const history = await fetchChat(activeChat)
    if (owner.current !== activeTransport) return
    const content = message.forkContent ?? message.blocks.filter(block => block.type === 'text').map(block => block.content).join('\n\n')
    const selected = message.historyEndIndex !== undefined
      ? history.find(entry => entry.history_end_index === message.historyEndIndex && entry.role === 'assistant' && entry.content === content && entry.created_at_ms === (message.forkCreatedAtMs ?? message.createdAtMs))
      : [...history].reverse().find(entry => entry.role === 'assistant' && entry.content === content)
    if (!selected || selected.history_end_index === undefined) throw new Error('This reply is not saved yet. Try again when the turn finishes.')
    const name = await forkChat(activeChat, selected.history_end_index, selected.history_revision)
    if (owner.current !== activeTransport) return
    await refreshChats()
    handleSelect(name)
  }, [activeChat, refreshChats, handleSelect, activeTransport])

  const handleEditMessage = useCallback(async (message: ChatMessage, content: string) => {
    const original = message.blocks.filter(block => block.type === 'text').map(block => block.content).join('\n\n')
    if (message.historyStartIndex === undefined) throw new Error('Wait until this message is saved before editing it.')
    await send(content, undefined, undefined, undefined, undefined, undefined, original,
      { index: message.historyStartIndex, createdAtMs: message.createdAtMs, requestId: message.requestId })
  }, [send])

  const handleDelete = useCallback(async (name: string) => {
    // Navigate before waiting for deletion and the sidebar refresh. Otherwise
    // completion can also close a different chat selected during the request.
    if (activeChat === name) handleNew()
    await remove(name)
  }, [remove, activeChat, handleNew])

  const handleDeleteProject = useCallback(async (names: string[]) => {
    if (activeChat && names.includes(activeChat)) handleNew()
    await removeMany(names)
  }, [removeMany, activeChat, handleNew])

  // ── Agent selector ────────────────────────────────────────────────────────────

  const handleSwitchAgent = useCallback(async (agentName: string | null) => {
    setSelectedAgent(agentName)
    if (activeChat) {
      await setSessionAgent(activeChat, agentName)
      add(activeChat, agentName ?? undefined)
      const session = await fetchSession(activeChat)
      setSessionInfo(session)
      setSecurityMode(session.security_mode ?? inheritedSecurityMode(agents, agentName))
      setSecurityModeOverride(sessionSecurityOverride(session))
      if (reasoningEffortOverride === null)
        setReasoningEffort(session.reasoning_effort ?? inheritedEffort(agents, agentName))
      if (modelOverride === null)
        setModel(session.model ?? inheritedModel(agents, agentName))
    } else if (reasoningEffortOverride === null) {
      setReasoningEffort(inheritedEffort(agents, agentName))
    }
    if (!activeChat && (modelOverride === null || modelOverride === profile.defaultModel)) {
      const preferred = agentName ? null : profile.defaultModel || null
      setModelOverride(preferred)
      setModel(preferred ?? inheritedModel(agents, agentName))
    }
    if (!activeChat && securityModeOverride === null)
      setSecurityMode(inheritedSecurityMode(agents, agentName))
    if (!activeChat && reasoningEffortOverride === profile.defaultEffort) {
      setReasoningEffortOverride(agentName ? null : profile.defaultEffort)
      setReasoningEffort(agentName ? inheritedEffort(agents, agentName) : profile.defaultEffort ?? inheritedEffort(agents, null))
    }
  }, [activeChat, add, agents, reasoningEffortOverride, modelOverride, securityModeOverride, profile.defaultModel, profile.defaultEffort])

  const handleSwitchSecurityMode = useCallback((mode: SecurityMode) => {
    const previous = securityMode
    const previousOverride = securityModeOverride
    // Default is a choice too, unless it is what the agent has.
    const nextOverride = mode === 'default' && inheritedSecurityMode(agents, selectedAgent) === mode ? null : mode
    setSecurityModeOverride(nextOverride)
    setSecurityMode(mode)
    if (activeChat) {
      void setSessionSecurityMode(activeChat, mode)
        .then(session => {
          setSessionInfo(session)
          setSecurityMode(session.security_mode)
          setSecurityModeOverride(sessionSecurityOverride(session))
        })
        .catch(() => {
          setSecurityMode(previous)
          setSecurityModeOverride(previousOverride)
        })
    }
  }, [activeChat, agents, securityMode, securityModeOverride, selectedAgent])

  const handleSwitchCwd = useCallback(async (path: string) => {
    const normalized = path.trim() || '.'
    if (!activeChat) {
      setPendingCwd(normalized)
      return
    }
    const session = await setSessionCwd(activeChat, normalized)
    setSessionInfo(session)
    setPendingCwd(session.cwd ?? normalized)
    await refreshChats()
  }, [activeChat, refreshChats])

  // The open session moves like a folder switch in its composer, so its header follows.
  const handleMoveChat = useCallback(async (name: string, path: string) => {
    if (name === activeChat) await handleSwitchCwd(path)
    else await moveChat(name, path)
  }, [activeChat, handleSwitchCwd, moveChat])

  const handleSwitchReasoningEffort = useCallback((choice: ReasoningEffortChoice) => {
    const previousEffort = reasoningEffort
    const previousOverride = reasoningEffortOverride
    const nextOverride = choice === 'default' ? null : choice
    setReasoningEffortOverride(nextOverride)
    setReasoningEffort(nextOverride ?? inheritedEffort(agents, selectedAgent))
    if (activeChat) {
      void setSessionReasoningEffort(activeChat, choice)
        .then(session => {
          setReasoningEffort(session.reasoning_effort)
          setReasoningEffortOverride(session.reasoning_effort_override ?? null)
        })
        .catch(() => {
          setReasoningEffort(previousEffort)
          setReasoningEffortOverride(previousOverride)
        })
    }
  }, [activeChat, agents, reasoningEffort, reasoningEffortOverride, selectedAgent])

  const handleSwitchModel = useCallback((choice: string | 'default') => {
    const previousModel = model
    const previousOverride = modelOverride
    const nextOverride = choice === 'default' ? null : choice
    const nextSlug = nextOverride ?? inheritedModel(agents, selectedAgent)
    setModelOverride(nextOverride)
    setModel(nextSlug)

    // Clamp the reasoning effort to the new model's supported set so a value
    // like "max" is not sent to a model that only accepts low/medium/high.
    if (reasoningEffortOverride !== null) {
      const nextEfforts = models.find(m => m.slug === nextSlug)?.reasoning_efforts
      if (nextEfforts && !nextEfforts.includes(reasoningEffortOverride)) {
        setReasoningEffortOverride(null)
        setReasoningEffort(inheritedEffort(agents, selectedAgent))
        if (activeChat) {
          void setSessionReasoningEffort(activeChat, 'default').catch(() => {})
        }
      }
    }

    if (activeChat) {
      void setSessionModel(activeChat, choice)
        .then(session => {
          setModel(session.model)
          setModelOverride(session.model_override ?? null)
        })
        .catch(() => {
          setModel(previousModel)
          setModelOverride(previousOverride)
        })
    }
  }, [activeChat, agents, model, modelOverride, models, reasoningEffortOverride, selectedAgent])

  const handleShowAgents = useCallback(() => {
    setActiveExternalView(null)
    setActiveWorkbenchView(null)
    setWorkbenchOpen(false)
    setActiveView('agents')
    setActiveChat(null)
    setSelectedAgent(null)
    void refreshAgents()
  }, [refreshAgents])

  /** Each time Search is asked for, also while it shows: it is then ready to type in. */
  const [searchOpened, setSearchOpened] = useState(0)
  const phone = usePhone()
  /** On a phone Search shows over the sidebar, and the page behind stays what it was. */
  const [phoneSearch, setPhoneSearch] = useState(false)
  if (!phone && phoneSearch) setPhoneSearch(false)
  const handleShowSearch = useCallback(() => {
    if (phone) { setPhoneSearch(true); return }
    setActiveExternalView(null)
    setActiveWorkbenchView(null)
    setWorkbenchOpen(false)
    setActiveView('search')
    setSearchOpened(count => count + 1)
  }, [phone])

  const handleShowConnections = useCallback(() => {
    setActiveExternalView(null)
    setActiveWorkbenchView(null)
    setWorkbenchOpen(false)
    setActiveView('connections')
    setActiveChat(null)
    setSelectedAgent(null)
  }, [])

  const handleShowSettings = useCallback(() => {
    settingsOpener.current = settingsFocusTarget()
    setSettingsSection('general')
    setSettingsListed(true)
    setSettingsMachineId(null)
    setSettingsOpen(true)
  }, [])
  const openSettingsSection = useCallback((section: string) => {
    settingsOpener.current = settingsFocusTarget()
    setWelcomeOpen(false)
    setSettingsSection(section)
    setSettingsListed(false)
    setSettingsMachineId(null)
    setSettingsOpen(true)
  }, [])
  const handleConfigureProvider = useCallback(() => openSettingsSection('providers'), [openSettingsSection])
  const [handledRequest, setHandledRequest] = useState<typeof settingsRequest>(null)
  if (settingsRequest !== handledRequest) {
    setHandledRequest(settingsRequest)
    if (settingsRequest) {
      setWelcomeOpen(false)
      setSettingsSection(settingsRequest.section)
      setSettingsListed(false)
      setSettingsMachineId(settingsRequest.machine ?? null)
      setSettingsOpen(true)
    }
  }

  // The host's dashboard, opened on its Usage page.
  const [usageRequest, setUsageRequest] = useState(0)
  const hasDashboard = externalNavigation.some(item => item.id === 'dashboard' && item.content !== undefined)
  const openUsage = useMemo(() => hasDashboard ? () => {
    setActiveWorkbenchView(null)
    setWorkbenchOpen(false)
    setActiveExternalView('dashboard')
    setUsageRequest(current => current + 1)
  } : undefined, [hasDashboard])

  // The account menu: usage, providers and settings, then the host's own entries.
  const accountMenuItems = useMemo<RuntimeIdentityMenuItem[]>(() => {
    const builtIn: RuntimeIdentityMenuItem[] = [
      ...(openUsage ? [{ label: 'Usage', icon: <Gauge size={14} />, onSelect: openUsage, opensPage: true }] : []),
      { label: 'Providers', icon: <PlugZap size={14} />, onSelect: handleConfigureProvider },
      { label: 'Settings', icon: <Settings size={14} />, onSelect: handleShowSettings },
      ...additionalSettingsSections.flatMap(({ id, accountMenuLabel, icon }) => accountMenuLabel
        ? [{ label: accountMenuLabel, icon, onSelect: () => openSettingsSection(id) }] : []),
    ]
    const hostItems = identityMenuItems.filter(item => item.label.toLowerCase() !== 'settings')
    return [...builtIn, ...hostItems.map((item, index) => index === 0 ? { ...item, separated: true } : item)]
  }, [openUsage, handleConfigureProvider, handleShowSettings, openSettingsSection, additionalSettingsSections, identityMenuItems])

  useEffect(() => {
    if (subagents === null || sendMessages === null || hideThinking === null) return
    remember(activeTransport, DEFAULTS_KEY, { ...recall(activeTransport, DEFAULTS_KEY, isDefaults), subagents, send_message: sendMessages, hide_thinking: hideThinking })
  }, [activeTransport, subagents, sendMessages, hideThinking])

  const updateSubagents = useCallback((enabled: boolean) => {
    const previous = subagents
    setSubagents(enabled)
    void saveRuntimeDefaults({ subagents: enabled })
      .then(saved => setSubagents(saved.subagents ?? enabled))
      .catch(() => setSubagents(previous))
  }, [subagents])

  const updateSendMessages = useCallback((enabled: boolean) => {
    const previous = sendMessages
    setSendMessages(enabled)
    void saveRuntimeDefaults({ send_message: enabled })
      .then(saved => setSendMessages(saved.send_message ?? enabled))
      .catch(() => setSendMessages(previous))
  }, [sendMessages])

  const updateHideThinking = useCallback((enabled: boolean) => {
    const previous = hideThinking
    setHideThinking(enabled)
    void saveRuntimeDefaults({ hide_thinking: enabled })
      .then(saved => setHideThinking(saved.hide_thinking ?? enabled))
      .catch(() => setHideThinking(previous))
  }, [hideThinking])

  const updateProfile = useCallback((next: LocalProfile) => {
    const local = { ...next, defaultModel: '', defaultEffort: null }
    saveLocalProfile(preferences, local)
    setProfile(local)
    if (!activeChat) setPendingCwd(startFolder(next, environment))
    // A chosen default model or effort becomes the runtime's global default.
    const changes: { model?: string; reasoning_effort?: ReasoningEffort } = {}
    if (next.defaultModel) changes.model = next.defaultModel
    if (next.defaultEffort) changes.reasoning_effort = next.defaultEffort
    if (!changes.model && !changes.reasoning_effort) return
    void saveRuntimeDefaults(changes)
      .then(() => fetchAgents())
      .then(nextAgents => {
        setAgents(previous => keepUnchanged(previous, nextAgents))
        if (!activeChat) {
          setModelOverride(null)
          setModel(inheritedModel(nextAgents, selectedAgent))
          setReasoningEffortOverride(null)
          setReasoningEffort(inheritedEffort(nextAgents, selectedAgent))
        }
      })
      .catch(() => { /* the settings page keeps the choice; the runtime keeps its default */ })
  }, [activeChat, selectedAgent, preferences, environment])

  // Settings of any machine: the one in use, or another chosen beside the page's title.
  const listedMachines = runtimeDirectory?.machines ?? NO_MACHINES
  const currentMachine: SettingsMachine = listedMachines.find(item => item.id === runtimeDirectory?.id)
    ?? { id: runtimeDirectory?.id ?? 'current', label: runtimeDirectory?.label ?? 'This machine', icon: runtimeDirectory?.icon ?? <Laptop />, transport: activeTransport, environment }
  const settingsMachines = listedMachines.includes(currentMachine) ? listedMachines : [currentMachine, ...listedMachines]
  // Kept while nothing changed: the dashboard stays mounted behind a chat that is streaming.
  const directoryId = runtimeDirectory?.id
  const dashboardMachines = useMemo(() => directoryId ? { machines: listedMachines, current: directoryId } : null, [listedMachines, directoryId])
  const localMachine = settingsMachines.find(item => item.environment === 'local')
  const chosenMachine = settingsMachines.find(item => item.id === settingsMachineId) ?? currentMachine
  const remoteControls = useRemoteControls(settingsOpen ? localMachine?.transport ?? null : null,
    settingsSection === 'remote-controls' && chosenMachine === localMachine)
  const hasRemoteControls = (item: SettingsMachine) => Boolean(item.remoteControls) || (item === localMachine && remoteControls.available)
  const pageMachines = settingsSection === 'remote-controls' ? settingsMachines.filter(hasRemoteControls) : settingsMachines
  const settingsMachine = pageMachines.includes(chosenMachine) ? chosenMachine : pageMachines[0] ?? currentMachine
  const settingsPageMachine = MACHINE_SECTIONS.includes(settingsSection) ? settingsMachine?.id : undefined
  useEffect(() => {
    onSettingsShown?.(settingsOpen ? { section: settingsSection, machine: settingsPageMachine } : null)
  }, [onSettingsShown, settingsOpen, settingsSection, settingsPageMachine])
  const showSettingsSection = (section: string) => {
    // The page that waits is this computer's.
    if (section === 'remote-controls' && remoteControls.waiting && localMachine) setSettingsMachineId(localMachine.id)
    setSettingsSection(section)
    setSettingsListed(false)
  }
  const hostSections = additionalSettingsSections.filter(section => !BUILT_IN_SECTIONS.includes(section.id))
  const hostSection = hostSections.find(section => section.id === settingsSection)
  const settingsSections: SettingsSection[] = [
    { id: 'appearance', label: 'Appearance', group: 'App', icon: <Palette size={15} /> },
    { id: 'general', label: 'General', group: 'Settings', icon: <Settings2 size={15} />, keywords: 'machine name folder workspace welcome setup linux environment wsl' },
    { id: 'providers', label: 'Providers', group: 'Settings', icon: <PlugZap size={15} /> },
    { id: 'models', label: 'Sessions', group: 'Settings', icon: <MessageSquare size={15} />, keywords: 'default model models effort subagents messages chats' },
    ...hostSections.filter(section => section.group === CONNECT_GROUP),
    ...(!hostSections.some(section => section.id === 'remote-controls') && settingsMachines.some(hasRemoteControls)
      ? [{ id: 'remote-controls', label: 'Remote controls', group: CONNECT_GROUP, icon: <Smartphone size={15} />, keywords: 'phone devices tailscale',
          notice: remoteControls.waiting ? 'A device is waiting' : undefined }] : []),
    ...hostSections.filter(section => section.group !== CONNECT_GROUP),
  ]

  // ── Send ──────────────────────────────────────────────────────────────────────

  const { waiting: waitingMessages, wait: waitToStart, takeBack: takeBackWaiting } = useWaitingStarts()
  // The folder of the new chat on screen; nothing while another chat is.
  const newFolder = useRef<string | null>(null)
  useLayoutEffect(() => { newFolder.current = activeChat ? null : pendingCwd })
  /** Sends the first messages of a new chat in WSL once WSL is open, wherever the user is by then. */
  const startInWsl = useCallback((text: string, distro: string) => {
    const name = generateChatName()
    let session: SessionInfo | undefined
    return waitToStart(pendingCwd, text, async () => {
      if (pendingCwd === '.') await fetchModels(activeTransport, distro)
      else session = await setSessionCwd(name, pendingCwd, activeTransport)
    }, async texts => {
      const here = () => owner.current === activeTransport && newFolder.current === pendingCwd
      const open = () => {
        newChatRef.current = name
        setSessionInfo(session ?? null)
        setActiveChat(name)
        setSettingsChat(name)
      }
      const place = session && { cwd: session.cwd, workspace_root: session.workspace_root, cwd_updated_at_ms: session.cwd_updated_at_ms }
      if (texts.length === 1 && here()) {
        add(name, selectedAgent ?? undefined, place)
        open()
        return send(texts[0], name, selectedAgent ?? undefined, securityModeOverride ?? undefined,
          reasoningEffortOverride ?? undefined, modelOverride ?? undefined)
      }
      await startChat(activeTransport, name, texts[0], {
        agent: selectedAgent ?? undefined, security_mode: securityModeOverride ?? undefined,
        reasoning_effort: reasoningEffortOverride ?? undefined, model: modelOverride ?? undefined,
      })
      add(name, selectedAgent ?? undefined, place)
      if (here()) open()
      for (const next of texts.slice(1)) await enqueueMessage(name, next, activeTransport)
    })
  }, [activeTransport, add, modelOverride, pendingCwd, reasoningEffortOverride, securityModeOverride, selectedAgent, send, waitToStart])

  const handleSend = useCallback(async (text: string) => {
    if (owner.current !== activeTransport) return
    if (!activeChat) {
      if (side) return startInWsl(text, side)
      const name = generateChatName()
      let initialSession: SessionInfo | undefined
      if (pendingCwd !== '.') {
        initialSession = await setSessionCwd(name, pendingCwd)
        if (owner.current !== activeTransport) return
        setSessionInfo(initialSession)
      }
      newChatRef.current = name
      add(name, selectedAgent ?? undefined, initialSession && {
        cwd: initialSession.cwd,
        workspace_root: initialSession.workspace_root,
        cwd_updated_at_ms: initialSession.cwd_updated_at_ms,
      })
      setActiveChat(name)
      setSettingsChat(name)
      const security = newChatSecurity(selectedAgent)
      if (security) { setSecurityMode(security); setSecurityModeOverride(security) }
      return send(text, name, selectedAgent ?? undefined, security ?? undefined,
        reasoningEffortOverride ?? undefined, modelOverride ?? undefined)
    }
    return send(text)
  }, [activeChat, add, send, selectedAgent, newChatSecurity, reasoningEffortOverride, modelOverride, pendingCwd, activeTransport, side, startInWsl])

  /** A message from the Agents page starts a chat with Configurer and opens it. */
  const handleConfigurerSend = useCallback((text: string) => {
    const name = generateChatName()
    newChatRef.current = name
    add(name, 'configurer')
    setActiveChat(name)
    setSettingsChat(name)
    setSelectedAgent('configurer')
    setActiveView('sessions')
    const security = newChatSecurity('configurer')
    if (security) { setSecurityMode(security); setSecurityModeOverride(security) }
    void send(text, name, 'configurer', security ?? undefined,
      reasoningEffortOverride ?? undefined, modelOverride ?? undefined)
  }, [add, send, newChatSecurity, reasoningEffortOverride, modelOverride])

  const selectedExternalView = externalNavigation.find(
    item => !item.rightPanel && item.id === activeExternalView && item.content !== undefined,
  )
  const reduceMotion = useReducedMotion()
  const externalViews = externalNavigation.filter(
    item => !item.rightPanel && item.content !== undefined,
  )
  const rightPanelItems = useMemo(
    () => externalNavigation.filter(item => item.rightPanel && item.content !== undefined),
    [externalNavigation],
  )
  const terminalItem = rightPanelItems.find(item => item.id === 'terminal')
  const runtimeNavigation = useMemo(() => externalNavigation.filter(item => !item.rightPanel).map(item => ({
    ...item,
    active: item.id === activeExternalView
      || (activeExternalView === null && item.active),
    onSelect: () => {
      if (item.content !== undefined) {
        setActiveWorkbenchView(null)
        setWorkbenchOpen(false)
        setUsageRequest(0)
        setActiveExternalView(item.id)
        if (item.keepMounted) {
          setMountedExternalViews(current => {
            if (current.has(item.id)) return current
            const next = new Set(current)
            next.add(item.id)
            return next
          })
        }
      }
      item.onSelect()
    },
  })), [externalNavigation, activeExternalView])
  const closeExternalView = useCallback(() => {
    setActiveExternalView(null)
  }, [])
  const closeWorkbench = useCallback(() => setWorkbenchOpen(false), [])
  const selectWorkbench = useCallback((view: WorkbenchView) => {
    setActiveExternalView(null)
    setActiveWorkbenchView(view)
    setWorkbenchTabs(current => current.includes(view) ? current : [...current, view])
    setWorkbenchOpen(true)
    const item = rightPanelItems.find(candidate => candidate.id === view)
    item?.onSelect()
  }, [rightPanelItems])
  const openAgentTerminal = useCallback((item: TerminalItem) => {
    if (!activeChat) return
    setAgentTerminal({ id: ++agentTerminalIdRef.current, chat: activeChat, name: item.name, label: terminalLabel(item) })
    selectWorkbench('terminal')
  }, [activeChat, selectWorkbench])
  const [fileOpenRequest, setFileOpenRequest] = useState<FileOpenRequest | null>(null)
  const fileOpenIdRef = useRef(0)
  const chatFolder = sessionInfo?.cwd ?? activeChatSession?.cwd ?? pendingCwd
  const chatWorkspaceRoot = sessionInfo?.workspace_root ?? activeChatSession?.workspace_root ?? runtimeFolder
  const resolveFile = useCallback((written: string) => workspaceFileLink(written, chatFolder, chatWorkspaceRoot), [chatFolder, chatWorkspaceRoot])
  const showFile = useCallback((path: string, directory: boolean) => {
    setFileOpenRequest({ id: ++fileOpenIdRef.current, path, reveal: directory ? 'directory' : 'file' })
    selectWorkbench('files')
  }, [selectWorkbench])
  const openFileLink = useCallback((href: string) => {
    const path = resolveFile(href)
    if (!path) return false
    setFileOpenRequest({ id: ++fileOpenIdRef.current, path })
    selectWorkbench('files')
    return true
  }, [resolveFile, selectWorkbench])
  const openReviewChange = useCallback((changeId: string) => {
    if (!activeChat) return
    setReviewSelectionRequest({
      chatName: activeChat,
      changeId,
      requestId: ++reviewSelectionRequestIdRef.current,
    })
    selectWorkbench('review')
  }, [activeChat, selectWorkbench])
  const acknowledgeReviewSelection = useCallback((requestId: number) => {
    setReviewSelectionRequest(current => current?.requestId === requestId ? null : current)
  }, [])
  const selectWorkbenchTab = useCallback((view: WorkbenchView | null) => {
    setActiveWorkbenchView(view)
  }, [])
  const composerRuntime = useMemo(() => runtimeDirectory && {
    placeOf: (folder: string) => runsIn(folder, host) ? wslPlace(runsIn(folder, host)!) : host.place,
    distributions: host.distributions,
    byFolder: host.mode === 'folder',
    label: runtimeDirectory.label,
    icon: runtimeDirectory.icon,
    options: [
      { id: runtimeDirectory.id ?? 'current', label: runtimeDirectory.label, icon: runtimeDirectory.icon, active: true },
      ...runtimeDirectory.peers.filter(peer => !peer.pending).map(peer => ({ id: peer.id, label: peer.label, icon: peer.icon, active: false })),
    ],
    // Once a session exists it stays on its runtime.
    onSelect: !activeChat ? runtimeDirectory.select : undefined,
  }, [runtimeDirectory, activeChat, host])
  const sidebarOverShader = selectedExternalView
    ? selectedExternalView.background === 'shader'
    : activeView !== 'search' && (activeView !== 'sessions' || activeChat === null)

  const toggleWorkspaceTools = useCallback(() => setWorkbenchOpen(value => !value), [])
  useEffect(() => {
    onWorkspaceToolsChange?.(!welcomeOpen && activeView === 'sessions' && !selectedExternalView
      ? { open: workbenchOpen, toggle: toggleWorkspaceTools } : null)
  }, [onWorkspaceToolsChange, activeView, selectedExternalView, workbenchOpen, toggleWorkspaceTools, welcomeOpen])

  useLayoutEffect(() => {
    onBackgroundVisibilityChange?.(welcomeOpen || sidebarOverShader)
  }, [onBackgroundVisibilityChange, sidebarOverShader, welcomeOpen])

  const closePhoneSearch = useCallback(() => setPhoneSearch(false), [])
  /** `leave` is given where it shows over another page. */
  const searchView = (leave?: () => void) => <SearchView opened={searchOpened} machines={settingsMachines}
    onSelectChat={(name, machine) => { if (machine && machine !== currentMachine.id) runtimeDirectory?.open(machine, name); else handleSelect(name); leave?.() }}
    onNewChat={() => { handleNew(); leave?.() }}
    revision={chats.map(chat => `${chat.name}:${chat.display_name}:${chat.cwd}:${chat.cwd_updated_at_ms}`).join('\n')} />

  return (
    <ProviderConfigurationContext.Provider value={handleConfigureProvider}>
    <ModelCatalogPendingContext.Provider value={!catalogLoaded}>
    <ModelCatalogContext.Provider value={models}>
    <UnavailableProvidersContext.Provider value={availability}>
    {/* Its own value while Settings is open: the dialog turns the pointer off on the
        body, and inheriting that would restyle the whole page as the sheet moves. */}
    <div style={{ pointerEvents: settingsOpen || settingsLeaving ? 'auto' : undefined }} className="relative z-[2] flex h-[var(--runtime-viewport-height,100dvh)] w-full overflow-hidden bg-transparent sm:pt-[env(safe-area-inset-top,0px)]">
      <div data-runtime-layout aria-hidden={welcomeOpen || undefined} inert={welcomeOpen} className="relative flex h-full w-full" style={{ zIndex: 1, visibility: welcomeOpen ? 'hidden' : undefined }}>
        <SidebarLayout desktop={Boolean(onWorkspaceToolsChange)} search={phoneSearch ? searchView : null} onSearchClosed={closePhoneSearch} sidebar={<AgentCatalogContext.Provider value={agents}>
        <Sidebar
          directory={runtimeDirectory}
          transport={activeTransport}
          connection={runtimeStatus}
          chats={chats}
          chatsLoading={chatsLoading}
          activeChat={activeExternalView === null ? activeChat : null}
          onSelect={handleSelect}
          onNew={handleNew}
          onNewInProject={handleNewInProject}
          onDelete={handleDelete}
          onDeleteProject={handleDeleteProject}
          onToggleHooks={toggleHooks}
          onRename={renameChat}
          onPin={pinChat}
          order={sidebarOrder}
          onReorder={reorderSidebar}
          onMove={handleMoveChat}
          activeView={activeExternalView === null ? activeView : null}
          onAgents={handleShowAgents}
          onConnections={handleShowConnections}
          onSearch={handleShowSearch}
          onSettings={handleShowSettings}
          brandLabel={brandLabel}
          identityLabel={identityLabel}
          identityInitial={identityInitial}
          identityMenuItems={accountMenuItems}
          onBrandSelect={onBrandSelect}
          externalNavigation={runtimeNavigation}
          initialDeleteChat={initialDeleteChat}
          overShader={sidebarOverShader}
        />
        </AgentCatalogContext.Provider>}>

        {notification && <div className="relative z-[15]">{notification}</div>}

        <LayoutGroup id="workspace-chat-input">
          {/* Content scrolls through the transparent caption; only scrollbar
              tracks and the initial content position reserve its height. */}
          <div data-workbench-open={workbenchOpen && activeView === 'sessions' && !selectedExternalView} className="runtime-main-pane relative flex h-full min-w-[min(20rem,100%)] flex-1">
          <div data-tauri-drag-region aria-hidden="true" className="absolute inset-x-0 top-0 z-50 h-[var(--desktop-titlebar-height,0px)]" />
          {externalViews.map(item => {
            const active = item.id === activeExternalView
            if (!active && !mountedExternalViews.has(item.id)) return null
            return (
              <div
                key={item.id}
                className={active ? 'contents' : 'hidden'}
                aria-hidden={!active}
              >
                <UsageRequestContext.Provider value={usageRequest}>
                <DashboardMachinesContext.Provider value={dashboardMachines}>
                  <ExternalViewContent content={item.content} close={closeExternalView}
                    active={active} openChat={handleSelect} newChat={handleNew} />
                </DashboardMachinesContext.Provider>
                </UsageRequestContext.Provider>
              </div>
            )
          })}
          {!selectedExternalView && (activeView === 'agents' ? (
            <MachineAgents machines={settingsMachines} current={currentMachine}
              onConfigureProvider={id => { handleConfigureProvider(); setSettingsMachineId(id) }}
              own={{
                initialCreating: initialAgentBuilder, agents, agentsLoading: !agentsLoaded, mcps,
                onSend: handleConfigurerSend, onRefreshAgents: refreshAgents,
                reasoningEffort, reasoningEffortOverride, inheritedReasoningEffort: inheritedEffort(agents, 'configurer'),
                onSwitchReasoningEffort: handleSwitchReasoningEffort,
                models, model, modelOverride, inheritedModel: inheritedModel(agents, 'configurer'), onSwitchModel: handleSwitchModel,
              }}
            />
          ) : activeView === 'search' ? (
            searchView()
          ) : activeView === 'connections' ? (
            <MachineCapabilities machines={settingsMachines} current={currentMachine}
              own={{ mcps, onRefresh: refreshMcps, chatFolders: chats.map(chat => chat.cwd), runtimeFolder }} />
          ) : (
            <FileLinkContext.Provider value={openFileLink}>
            <WorkspacePathContext.Provider value={resolveFile}>
            <ChatPanel
              runtime={composerRuntime}
              onFork={handleForkMessage}
              onEdit={handleEditMessage}
              chatName={activeChat}
              messages={messages}
              rows={messageRows}
              older={olderMessages}
              loading={loading}
              connection={connection !== 'online' ? connection : openingSide || (!activeChat && waitingMessages.length > 0) ? 'opening-wsl' : synced ? 'online' : 'connecting'}
              settingsPending={Boolean(activeChat) && settingsChat !== activeChat}
              streaming={streaming}
              busy={busy}
              queue={activeChat ? queue : waitingMessages}
              queueNote={activeChat ? undefined : 'sent when WSL is ready'}
              onSteerQueued={activeChat ? steerQueued : undefined}
              onTakeBackQueued={activeChat ? takeBackQueued : takeBackWaiting}
              terminals={terminals}
              onOpenTerminal={terminalItem ? openAgentTerminal : undefined}
              onStopTerminal={stopTerminal}
              pendingInput={pendingInput}
              approvalNote={approvalNote}
              session={sessionInfo}
              agents={agents}
              pendingAgent={selectedAgent}
              onSend={handleSend}
              onAbort={abort}
              onRespond={respond}
              onSwitchAgent={handleSwitchAgent}
              securityMode={securityMode}
              onSwitchSecurityMode={handleSwitchSecurityMode}
              sandboxProblem={sandboxProblem}
              cwd={pendingCwd}
              workspaceRoot={sessionInfo?.workspace_root ?? activeChatSession?.workspace_root ?? runtimeFolder}
              onSwitchCwd={handleSwitchCwd}
              reasoningEffort={reasoningEffort}
              reasoningEffortOverride={reasoningEffortOverride}
              inheritedReasoningEffort={inheritedEffort(agents, selectedAgent)}
              onSwitchReasoningEffort={handleSwitchReasoningEffort}
              models={models}
              model={model}
              modelOverride={modelOverride}
              inheritedModel={inheritedModel(agents, selectedAgent)}
              onSwitchModel={handleSwitchModel}
              initialEntrance={!entered}
              onEntranceComplete={() => { workspaceEntered = true; setEntered(true) }}
              onOpenReviewChange={openReviewChange}
            />
            </WorkspacePathContext.Provider>
            </FileLinkContext.Provider>
          ))}
          </div>
          {activeView === 'sessions' && !selectedExternalView && (
            <WorkbenchMenu
              open={workbenchOpen}
              onOpenChange={setWorkbenchOpen}
              tabs={workbenchTabs}
              activeView={activeWorkbenchView}
              onSelect={selectWorkbench}
              onSelectTab={selectWorkbenchTab}
              overShader={sidebarOverShader}
              hideToggle={Boolean(onWorkspaceToolsChange)}
            >
              {workbenchTabs.map(view => (
                <div key={view} aria-hidden={activeWorkbenchView !== view} className={activeWorkbenchView === view ? 'absolute inset-0 flex' : 'hidden'}>
                  {/* The tool's code loads in a moment; the tool then shows its own skeleton. */}
                  <Suspense fallback={<div role="status" aria-label="Loading workspace tool" className="flex-1" />}>
                    <WorkspaceWorkbench
                      key={side ?? ''}
                      view={view}
                      active={workbenchOpen && activeWorkbenchView === view}
                      chatName={activeChat ?? ''}
                      reviewRevision={reviewRevision}
                      cwd={sessionInfo?.cwd ?? activeChatSession?.cwd ?? pendingCwd}
                      workspaceRoot={sessionInfo?.workspace_root ?? activeChatSession?.workspace_root}
                      reviewSelectionRequest={reviewSelectionRequest}
                      onReviewSelectionHandled={acknowledgeReviewSelection}
                      fileOpenRequest={fileOpenRequest}
                      terminalContent={terminalItem && view === 'terminal'
                        ? typeof terminalItem.content === 'function'
                          ? controls => (terminalItem.content as Exclude<typeof terminalItem.content, ReactNode>)({ ...controls, openChat: handleSelect, newChat: handleNew, agentTerminal })
                          : terminalItem.content
                        : undefined}
                      onClose={closeWorkbench}
                    />
                  </Suspense>
                </div>
              ))}
            </WorkbenchMenu>
          )}
        </LayoutGroup>
        </SidebarLayout>
      </div>

      <ContextMenuHost workspaceRoot={chatWorkspaceRoot} chatFolder={chatFolder} onShowFile={showFile} />

      <DialogPrimitive.Root open={settingsOpen} onOpenChange={changeSettingsOpen}>
      <DialogPrimitive.Portal forceMount>
      <AnimatePresence onExitComplete={() => setSettingsLeaving(false)}>
        {settingsOpen && (
          <DialogPrimitive.Overlay forceMount asChild>
          <motion.div
            className={`fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-5 settings-backdrop ${MODAL_BACKDROP}`}
            initial={reduceMotion || settingsKept ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.18 }}
          >
            <WindowDragStrip />
            <DialogPrimitive.Content forceMount asChild aria-modal="true" aria-describedby={undefined} onInteractOutside={keepOpenForWindow}
              onOpenAutoFocus={event => {
                settingsOpener.current ??= settingsFocusTarget()
                if (!settingsKept) return
                // Nobody clicked the search field: keep the focus inside, but on nothing.
                event.preventDefault()
                ;(event.currentTarget as HTMLElement).focus({ preventScroll: true })
              }}
              onCloseAutoFocus={event => {
                event.preventDefault()
                if (settingsOpener.current?.isConnected) settingsOpener.current.focus()
              }}
            >
            <motion.div
              initial={reduceMotion || settingsKept ? false : phone ? { y: '100%' } : { opacity: 0, y: 10, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={phone ? { y: '100%' } : { opacity: 0, y: 8, scale: 0.985 }}
              transition={{ duration: reduceMotion ? 0 : phone ? SHEET_MS / 1000 : 0.22, ease: SHEET_EASE }}
              className="relative w-full max-w-5xl outline-none"
            >
              <DialogPrimitive.Title className="sr-only">Settings</DialogPrimitive.Title>
              <SettingsShell
                sections={settingsSections}
                activeSection={settingsSection}
                onSectionChange={showSettingsSection}
                listed={settingsListed}
                onList={showSettingsList}
                onClose={closeSettings}
              >
                {hostSection ? hostSection.content : settingsSection === 'appearance' ? <AppearanceSettings /> : (
                  <SettingsTitleContext.Provider value={MACHINE_SECTIONS.includes(settingsSection) && pageMachines.length > 1
                    ? <MachineMenu machines={pageMachines} value={settingsMachine} onChange={setSettingsMachineId} /> : null}>
                    {settingsSection === 'remote-controls' ? settingsMachine.remoteControls ?? (
                      hasRemoteControls(settingsMachine) && <SettingsPage title="Remote controls" description="The devices that can control Nubols on this computer.">
                        <RemoteControlsSettings account={phoneAccount} transport={settingsMachine.transport} />
                      </SettingsPage>
                    ) : settingsMachine.locked && settingsSection !== 'general' ? (
                      <SettingsPage title={settingsSections.find(section => section.id === settingsSection)?.label ?? ''} description={settingsMachine.locked}>{null}</SettingsPage>
                    ) : settingsMachine !== currentMachine ? (
                      <OtherMachineSettings key={settingsMachine.id} machine={settingsMachine} section={settingsSection} phoneAccount={phoneAccount}
                        onConfigureProvider={() => setSettingsSection('providers')} />
                    ) : settingsSection === 'providers' ? (
                      <SettingsPage title="Providers" description={PROVIDERS_DESCRIPTION}>
                        <ProviderSettings
                          transport={activeTransport}
                          environment={environment}
                          providerHostServices={providerHostServices}
                          onProviderConnected={refreshModels}
                        />
                      </SettingsPage>
                    ) : (
                      <LocalSettings key={settingsSection} environment={environment} section={settingsSection} profile={profile} models={models}
                        runtimeModel={inheritedModel(agents, null) || models[0]?.slug || ''} runtimeEffort={inheritedEffort(agents, null)}
                        workspaceRoot={runtimeFolder ?? sessionInfo?.workspace_root} chatFolder={activeChat ? sessionInfo?.cwd : undefined} onSave={updateProfile}
                        subagents={subagents} onSubagentsChange={updateSubagents}
                        hideThinking={hideThinking} onHideThinkingChange={updateHideThinking}
                        sendMessages={sendMessages} onSendMessagesChange={updateSendMessages} phoneAccount={phoneAccount} machine={settingsMachine}
                        onWelcome={enableWelcome ? () => { setSettingsOpen(false); setWelcomeOpen(true) } : undefined}>{settingsSection === 'general' && settingsMachine.general}</LocalSettings>
                    )}
                  </SettingsTitleContext.Provider>
                )}
              </SettingsShell>
            </motion.div>
            </DialogPrimitive.Content>
          </motion.div>
          </DialogPrimitive.Overlay>
        )}
      </AnimatePresence>
      </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {welcomeOpen && <WelcomeSetup environment={environment} providerHostServices={providerHostServices} profile={profile} transport={activeTransport} models={models}
        runtimeModel={inheritedModel(agents, null) || models[0]?.slug || ''} runtimeEffort={inheritedEffort(agents, null)}
        subagents={subagents ?? false} offerCloud={Boolean(onCloudLogin)}
        onRefreshModels={refreshModels} onComplete={(next, options) => {
          updateProfile(next)
          if (options.subagents !== (subagents ?? false)) updateSubagents(options.subagents)
          if (options.deviceName !== null) void nameComputer(options.deviceName, phoneAccount).then(rememberOwnMachine).catch(() => { /* Settings, General shows what was kept */ })
          setWelcomeOpen(false)
          if (options.cloud) onCloudLogin?.()
        }} />}

    </div>
    </UnavailableProvidersContext.Provider>
    </ModelCatalogContext.Provider>
    </ModelCatalogPendingContext.Provider>
    </ProviderConfigurationContext.Provider>
  )
}

function ExternalViewContent({ content, ...controls }: {
  content: RuntimeNavigationItem['content']
  close: () => void
  active: boolean
  openChat: (name: string) => void
  newChat: () => void
}) {
  return typeof content === 'function' ? content(controls) : content
}
