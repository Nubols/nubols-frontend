import { pathInWsl, windowsPath } from './wslFolder'
import type { SidebarOrder } from './projectGroups'
import { batchText } from './batchText'
import {
  createHttpRuntimeTransport,
  type RuntimeTransport,
} from '../runtime/transport'
import { attachmentRequest } from './attachmentRequest'

let transport: RuntimeTransport = createHttpRuntimeTransport('/api')
let commandsRequest: Promise<RuntimeCommand[]> | null = null

/**
 * Selects the single runtime endpoint mounted by the current application shell.
 * Standalone Web keeps the default `/api`; Nubols Cloud supplies an
 * operator-scoped gateway URL. A browser surface mounts one active runtime at
 * a time, so container addresses and credentials never enter the UI contract.
 */
export function configureRuntimeTransport(nextTransport: RuntimeTransport): void {
  // Set again at every render: only another runtime forgets the side.
  if (transport !== nextTransport) wslSide = undefined
  transport = nextTransport
  commandsRequest = null
}

// On Windows a session in a WSL folder runs in that distribution. Requests that
// name a chat find it by themselves; these name no chat.
let wslSide: string | undefined
const ON_SIDE = /^\/(commands|changes|workspace|files)(?=[/?]|$)/

/** The distribution the open session, or the folder chosen for a new one, is in. */
export function setRuntimeSide(distro: string | undefined): void {
  if (wslSide === distro) return
  wslSide = distro
  commandsRequest = null
}
const onSide = (path: string, distro: string | undefined) => distro ? `${path}${path.includes('?') ? '&' : '?'}wsl=${encodeURIComponent(distro)}` : path

/** A path of the open session as this computer's own programs open it. */
export const pathOnComputer = (path: string) => wslSide && /^\/(?!\/)/.test(path) ? windowsPath(path, wslSide) : path
/** A file chosen on this computer as the open session opens it. */
export const pathInSession = (path: string) => wslSide ? pathInWsl(path, wslSide) : path

/** The runtime these requests go to. */
export function runtimeTransport(): RuntimeTransport {
  return transport
}

function runtimeRequest(path: string, init?: RequestInit): Promise<Response> {
  return transport.request(ON_SIDE.test(path) ? onSide(path, wslSide) : path, init)
}

/** The JSON body of a successful response; failures throw with the runtime's error. */
async function successJson(response: Response): Promise<Record<string, unknown>> {
  const body = await response.json().catch(() => null) as Record<string, unknown> | null
  if (!response.ok || !body || typeof body !== 'object' || Array.isArray(body)) {
    const error = typeof body?.error === 'string' ? body.error : `HTTP ${response.status}`
    throw Object.assign(new Error(error), { status: response.status })
  }
  return body
}

export async function uploadAttachment(file: File, cwd = '.', signal?: AbortSignal): Promise<string> {
  if (!file.size || file.size > 10 * 1024 * 1024) throw new Error('Each attachment must be between 1 byte and 10 MiB.')
  return attachmentRequest(async signal => {
    const response = await runtimeRequest(`/files/upload?name=${encodeURIComponent(file.name)}&cwd=${encodeURIComponent(cwd)}`, {
      method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' }, signal,
    })
    if (!response.ok) throw new Error(`Attachment upload failed (${response.status}): ${await response.text()}`)
    const result = await response.json()
    if (typeof result.path !== 'string' || !/^(\/|[a-z]:[\\/])/i.test(result.path) || /[\r\n]/.test(result.path)) throw new Error('Invalid attachment path')
    return result.path
  }, signal)
}
export async function deleteAttachment(path: string, signal?: AbortSignal): Promise<void> {
  return attachmentRequest(async signal => {
    const response = await runtimeRequest(`/files/attachment?path=${encodeURIComponent(path)}`, { method: 'DELETE', signal })
    if (!response.ok && response.status !== 404) throw new Error(`Cannot delete attachment (${response.status})`)
  }, signal)
}

export interface ToolDisplay {
  label: string
  primary: string
  kind: 'silent' | 'command' | 'edit' | 'list' | 'json' | string
}

export interface WorkspaceChange {
  id: string
  path: string
  absolute_path?: string
  session?: string
  run_id?: string
  tool_call_id?: string
  operation: 'create' | 'modify' | string
  status: 'applied' | 'reverted' | string
  patch?: string
  [key: string]: unknown
}

export interface WorkspaceFileEntry {
  name: string
  path: string
  type: 'directory' | 'file'
  size: number
}

export interface WorkspaceFileContent {
  path: string
  content: string
  size: number
  binary?: boolean
  too_large?: boolean
}

/** One piece of the system prompt, in the order the model reads them. */
export interface SystemPromptPart {
  /** What it is: instructions, session, mcps, skills, or where a rule comes from (project, rules, agent). */
  kind: string
  name: string
  /** The file it comes from; empty when it has none. */
  path: string
  text: string
}

export interface SystemPromptPayload {
  chat: string
  system_prompt: string
  /** Older runtimes only send the whole prompt. */
  parts?: SystemPromptPart[]
  tools: unknown[]
}

export interface ToolCallEntry {
  id?: string
  item_id?: string
  name: string
  args: Record<string, unknown>
  result?: Record<string, unknown>
  display?: ToolDisplay
  created_at_ms?: number
  completed_at_ms?: number
}

export interface Message {
  request_id?: string
  history_start_index?: number
  history_end_index?: number
  history_revision?: string
  role: 'user' | 'assistant' | 'event' | 'thinking' | 'command'
  content: string
  command?: string
  command_input?: boolean
  format?: 'text' | 'help' | 'context' | 'usage' | 'config'
  data?: Record<string, unknown>
  output?: CommandOutputItem[]
  thinking?: string
  hook?: string
  source?: string
  sender_title?: string
  event?: string
  /** A run_error: the provider the user has to sign in to, or set up, before trying again. */
  provider_setup?: string
  /** Automatic notices (event "terminal" or "subagent"): what finished and whether it went well. */
  terminal?: string
  subagent?: string
  exit_code?: number
  ok?: boolean
  tool_calls?: ToolCallEntry[]
  stopped?: boolean
  /** Sent while a turn ran and taken into it ("Steer"); content is what the user wrote. */
  steered?: boolean
  /** Old steered messages stored the harness preamble in content and the user's words here. */
  display_content?: string
  created_at_ms?: number
  completed_at_ms?: number
}

export type SSEEvent =
  | { type: 'user_accepted'; message_index: number; created_at_ms: number; request_id: string }
  | { type: 'error'; message: string }
  /** `provider_setup`: the text is an error, and the user has to set up this provider first. */
  | { type: 'text';        content: string; provider_setup?: string }
  | { type: 'thinking';    content: string }
  | { type: 'tool_call';   id?: string; item_id?: string; name: string; args: Record<string, unknown>; display?: ToolDisplay; created_at_ms?: number }
  | { type: 'tool_result'; id?: string; item_id?: string; name: string; result: Record<string, unknown>; display?: ToolDisplay }
  | { type: 'user_input';  id: string; prompt: string; options: string[] }
  | { type: 'status';       status: 'stopped' }
  | { type: 'compaction';   content: string }
  /** An automatic notice added to the transcript, such as a background terminal finishing. */
  | { type: 'notice';       message: Message }
  | { type: 'steered';      message: Message }
  | { type: 'compaction_start' }
  | { type: 'compaction_end' }
  | { type: 'command_result'; command: string; format: 'text' | 'help' | 'context' | 'usage' | 'config'; content: string; data: Record<string, unknown>; output?: CommandOutputItem[] }

/** One piece of a command's result: a labelled field, a heading, a listed command, or text. */
export interface CommandOutputItem {
  kind: string
  label: string
  values: string[]
}

export interface RuntimeCommand {
  name: string
  description: string
}

export function fetchCommands(): Promise<RuntimeCommand[]> {
  if (!commandsRequest) {
    const pending = runtimeRequest('/commands').then(async response => {
      if (!response.ok) throw new Error(`Failed to fetch commands (${response.status})`)
      const data = await response.json()
      if (!Array.isArray(data.commands)) throw new Error('Invalid commands response')
      return data.commands.filter((command: unknown): command is RuntimeCommand => {
        if (!command || typeof command !== 'object') return false
        const item = command as Record<string, unknown>
        return typeof item.name === 'string' && typeof item.description === 'string'
      })
    }).catch(error => {
      if (commandsRequest === pending) commandsRequest = null
      throw error
    })
    commandsRequest = pending
  }
  return commandsRequest
}

/** What waits for a busy chat, in the order it will run: the user's messages and hooks. */
export interface QueueItem {
  id: string
  kind: 'message' | 'hook'
  /** The message, or the hook's name. */
  label: string
  content: string
  /** A message the user chose to steer with: the running turn takes it next. */
  steer: boolean
  /** What started a hook ("cron", "terminal:bash-1", …); older runtimes omit it. */
  source?: string
}

/** One of the chat's terminals: a REPL or shell, or a bash command moved to the background. */
export interface TerminalItem {
  name: string
  command: string
  /** The bash call's plain-words description, when it had one. */
  description?: string
  started_at_ms: number
  running: boolean
  exit_code?: number
}

export type HookSSEEvent =
  | SSEEvent
  | { type: 'queue'; items: QueueItem[] }
  | { type: 'terminals'; items: TerminalItem[] }
  /** A queued message of the user's starts its turn. */
  | { type: 'queued_turn_start'; message: Message }
  /** A user message submitted from another client (e.g. TUI) starts a turn. */
  | { type: 'user_message'; run_id?: string; message: Message }
  | { type: 'live_run_start'; run_id: string; history_size?: number }
  | { type: 'live_run_end'; run_id: string; status?: string; error?: string }
  | { type: 'hook_start'; hook: string; trigger: string; content?: string; phase?: 'queued' }
  | { type: 'hook_running'; hook: string }
  | { type: 'hook_end';   hook: string; discarded?: boolean }
  | { type: 'background_start'; source: 'subagent'; label?: string }
  | { type: 'background_end'; source: 'subagent' }

export interface AgentInfo {
  name: string
  prompt?: string
  description?: string
  /** Its icon's name, '' for the usual one; undefined on runtimes from before v0.4.0. */
  icon?: string
  /** The color of that icon, a name in agentColors; none when empty. */
  color?: string
  model?: string
  temperature?: number
  max_tokens?: number
  reasoning_effort?: ReasoningEffort
  thinking?: boolean
  tools?: Record<string, string>
  mcp?: string[]
  skills?: string[]
  hooks?: string[]
  rules?: string[]
  commands?: string[]
  context_limit?: number
  auto_summarize?: boolean
  security_mode?: SecurityMode
  is_default?: boolean
  profile?: Partial<AgentInfo>
  /** false when its prompt takes the place of Nubols' own instructions, instead of following them. */
  base_instructions?: boolean
  /** Default only: Nubols' own instructions; undefined on runtimes from before v0.4.0. */
  instructions?: string
  /** Default only: the tools it gives without a tool list of its own. */
  ordinary_tools?: Record<string, string>
}

export interface CapabilityFileInfo {
  name: string
  description?: string
  content: string
  scope: 'workspace' | 'inherited' | 'available' | string
  source?: string
  /** The project a rule belongs to, when it was asked for by folder. */
  folder?: string
}

export interface HookInfo {
  name: string
  event: 'webhook' | 'telegram' | 'cron' | 'file'
  default?: boolean
  prompt?: string
  path?: string
  every?: string
  at?: string
  filter?: Record<string, unknown>
  secret?: string
  telegram_token?: string
}

export interface ToolInfo {
  name: string
  description?: string
}

export interface CapabilityCatalog {
  mcps: McpInfo[]
  skills: CapabilityFileInfo[]
  commands: CapabilityFileInfo[]
  hooks: HookInfo[]
  rules: CapabilityFileInfo[]
  tools: ToolInfo[]
}

export interface ModelInfo {
  slug: string
  display_name?: string
  description?: string
  provider?: string
  reasoning_efforts?: string[]
}

export interface ModelCatalog {
  models: ModelInfo[]
  /** `type` is set for providers the user added. */
  providers?: { id: string; display_name?: string; type?: string; configured: boolean }[]
  default_model: string
  warning?: string | null
}

export interface McpInfo {
  name: string
  description?: string
  transport: 'http' | 'stdio'
  url?: string
  command?: string[]
  excluded_by_default: boolean
  loaded: boolean
  tools?: number
  env?: Record<string, string>
  headers?: Record<string, string>
  include?: string[]
  exclude?: string[]
  state?: string
  error?: string
  generation?: number
}

export interface RunInfo {
  id: string
  chat: string
  parent: string | null
  source: string
  label: string
  status: string
  input_prompt: string
  input_options: string[]
  started_at_ms: number
  updated_at_ms: number
  cancellable: boolean
}

export type RunStatusEvent =
  | { type: 'run_snapshot'; runs: RunInfo[] }
  | { type: 'run_status'; action: 'started' | 'updated' | 'finished'; run: RunInfo }
  | { type: 'chat_title'; chat: string; display_name: string }
  | { type: 'chat_renamed'; previous: string; chat: string }
  | { type: 'chats_changed' }
  | { type: 'chat_unread'; chat: string; unread: boolean }

export interface ChatSession {
  name: string
  /** The WSL distribution it runs in, on a Windows computer. */
  wsl?: string
  display_name?: string
  agent?: string
  /** The icon and color that agent chose. Absent on older runtimes. */
  agent_icon?: string
  agent_color?: string
  description?: string
  has_hooks?: boolean
  hooks_paused?: boolean
  /** When the chat was pinned; 0 or absent when it is not. */
  pinned_at_ms?: number
  /** A reply ended here and no client has shown it since. Absent on older runtimes. */
  unread?: boolean
  kind?: string
  parent_chat?: string | null
  purpose?: string
  status?: string
  terminal?: boolean
  depth?: number
  last_child?: boolean
  has_next_sibling?: boolean
  run?: RunInfo | null
  /** Set by the app, not the runtime: a command still runs after the reply ended. */
  background_terminals?: boolean
  cwd?: string
  cwd_updated_at_ms?: number
  workspace_root?: string
}

export interface SessionInfo {
  chat: string
  wsl?: string
  agent?: string | null
  description?: string
  model: string
  model_source?: 'session' | 'agent' | 'config' | string
  model_override?: string | null
  temperature?: number
  max_tokens?: number
  thinking?: boolean
  reasoning_effort: ReasoningEffort
  reasoning_effort_source?: 'session' | 'agent' | 'config' | string
  reasoning_effort_override?: ReasoningEffort | null
  tools?: Record<string, string>
  mcp?: string[]
  skills?: string[]
  security_mode: SecurityMode
  /** None: it follows its agent. */
  security_mode_override?: SecurityMode | null
  workspace_root?: string
  cwd?: string
  cwd_updated_at_ms?: number
}

export type SecurityMode = 'default' | 'sandbox' | 'full'
export type ReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type ReasoningEffortChoice = ReasoningEffort | 'default'

export async function fetchAgents(owner: RuntimeTransport = transport, distro?: string): Promise<AgentInfo[]> {
  const data = await successJson(await owner.request(onSide('/agents', distro)))
  const agents = Array.isArray(data.agents) ? data.agents as AgentInfo[] : []
  const defaultAgent = data.default as AgentInfo | undefined
  return defaultAgent ? [{ ...defaultAgent, name: 'Default' }, ...agents] : agents
}

export async function fetchRuntimeCapabilities(owner: RuntimeTransport = transport): Promise<unknown> {
  return successJson(await owner.request('/runtime/capabilities'))
}

/** The folder the runtime works in, when it reports one (managed workspaces do). */
export async function fetchWorkspaceRoot(owner: RuntimeTransport = transport): Promise<string | undefined> {
  const data = await fetchRuntimeCapabilities(owner) as
    { runtime_metadata?: { paths?: { workspace?: unknown } }; workspace_root?: unknown }
  // The host's metadata (Cloud) first; a desktop runtime reports its own folder.
  const root = data.runtime_metadata?.paths?.workspace ?? data.workspace_root
  return typeof root === 'string' && root ? root : undefined
}

export interface RuntimeDefaults {
  model?: string
  reasoning_effort?: ReasoningEffortChoice
  security_mode?: SecurityMode
  /** Neither show thinking nor ask for its summaries (on by default). */
  hide_thinking?: boolean
  /** Offer the subagent tools to chats without a configured agent (off by default). */
  subagents?: boolean
  /** Offer send_message, so sessions can message each other (off by default). */
  send_message?: boolean
}

export async function fetchRuntimeDefaults(owner: RuntimeTransport = transport): Promise<RuntimeDefaults> {
  return await successJson(await owner.request('/configuration/defaults')) as RuntimeDefaults
}

/** The runtime's global defaults, shared with the TUI's /config and the Default agent. */
export async function saveRuntimeDefaults(changes: RuntimeDefaults, owner: RuntimeTransport = transport): Promise<RuntimeDefaults> {
  const res = await owner.request('/configuration/defaults', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  })
  const data = await res.json().catch(() => ({})) as RuntimeDefaults & { error?: string }
  if (!res.ok) throw new Error(data.error ?? `Failed to save defaults (${res.status})`)
  return data
}

export type ConfigurationDocumentKind = 'agents' | 'skills' | 'rules' | 'commands'
export interface ConfigurationDocument {
  content: string
  revision: string
  exists: boolean
  source: string
  agent?: AgentInfo
  skill?: { name: string; description: string; content: string }
}

async function configurationWriteError(res: Response, action: string): Promise<never> {
  if (res.status === 409) throw new Error('This configuration changed while you were editing. Your draft has been kept. Reopen the editor and reconcile the newer changes before saving.')
  const data = await res.json().catch(() => null) as { error?: string } | null
  throw new Error(data?.error ?? `Failed to ${action} (${res.status})`)
}

export interface ConfigurationEntry {
  shared_revision?: string
  value: Record<string, unknown>
  revision: string
  exists: boolean
  source: string
}

export async function fetchConfigurationEntry(kind: 'hooks' | 'mcps', name: string, owner: RuntimeTransport = transport): Promise<ConfigurationEntry> {
  const res = await owner.request(`/configuration/entries/${kind}/${encodeURIComponent(name)}`)
  if (!res.ok) return configurationWriteError(res, 'load configuration')
  return res.json() as Promise<ConfigurationEntry>
}

const inFolder = (folder?: string) => folder ? `?folder=${encodeURIComponent(folder)}` : ''

/** `folder` picks a project's own rule; other kinds have none. */
export async function fetchConfigurationDocument(kind: ConfigurationDocumentKind, name: string, folder?: string, owner: RuntimeTransport = transport): Promise<ConfigurationDocument> {
  const res = await owner.request(`/configuration/documents/${kind}/${encodeURIComponent(name)}${inFolder(folder)}`)
  if (!res.ok) return configurationWriteError(res, 'load configuration')
  return res.json() as Promise<ConfigurationDocument>
}

/** Runtimes before 0.4.0 ignore `folder` and would save the rule for every chat.
    They answer this with a document; newer ones refuse a folder that isn't a full path. */
export async function requireProjectRules(owner: RuntimeTransport = transport): Promise<void> {
  const res = await owner.request('/configuration/documents/rules/new?folder=.')
  if (res.ok) throw new Error('This runtime is too old to keep rules in a project. Restart it to update it, or choose All chats.')
}

export async function saveAgent(name: string, agentMd: string, expectedRevision: string, owner: RuntimeTransport = transport): Promise<void> {
  const res = await owner.request(`/agents/${encodeURIComponent(name)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ agent_md: agentMd, expected_revision: expectedRevision }),
  })
  if (!res.ok) await configurationWriteError(res, 'save agent')
}

export async function fetchMcps(owner: RuntimeTransport = transport): Promise<McpInfo[]> {
  const res = await owner.request('/mcps')
  if (!res.ok) throw new Error(`Failed to load connections (${res.status})`)
  const data = await res.json() as { mcps: McpInfo[] }
  return data.mcps
}

export const isCapabilityCatalog = (value: unknown): value is CapabilityCatalog => typeof value === 'object' && value !== null

/** `folders`: projects whose own rules are listed too. */
export async function fetchCapabilities(folders: string[] = [], owner: RuntimeTransport = transport): Promise<CapabilityCatalog> {
  const query = folders.map(folder => `folder=${encodeURIComponent(folder)}`).join('&')
  const res = await owner.request(`/capabilities${query && `?${query}`}`)
  if (!res.ok) throw new Error(`Failed to load capabilities (${res.status})`)
  return res.json() as Promise<CapabilityCatalog>
}

export async function saveFileCapability(
  kind: 'skills' | 'rules' | 'commands', name: string, content: string, expectedRevision: string, folder?: string, owner: RuntimeTransport = transport,
): Promise<void> {
  const res = await owner.request(`/capabilities/${kind}/${encodeURIComponent(name)}${inFolder(folder)}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, expected_revision: expectedRevision }),
  })
  if (!res.ok) await configurationWriteError(res, `save ${kind.slice(0, -1)}`)
}

export async function saveHook(name: string, hook: Omit<HookInfo, 'name'>, expectedRevision: string, expectedSharedRevision: string, owner: RuntimeTransport = transport): Promise<void> {
  const res = await owner.request(`/capabilities/hooks/${encodeURIComponent(name)}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...hook, expected_revision: expectedRevision, expected_shared_revision: expectedSharedRevision }),
  })
  if (!res.ok) await configurationWriteError(res, 'save hook')
}

export async function deleteCapability(kind: 'agents' | 'mcps' | 'skills' | 'rules' | 'commands' | 'hooks', name: string, expectedRevision: string, folder?: string, owner: RuntimeTransport = transport): Promise<void> {
  const res = await owner.request(`/capabilities/${kind}/${encodeURIComponent(name)}${inFolder(folder)}`, { method: 'DELETE', headers: expectedRevision ? { 'If-Match': expectedRevision } : undefined })
  if (!res.ok) await configurationWriteError(res, 'delete capability')
}

export interface NewMcpInput {
  name: string
  description: string
  transport: 'http' | 'stdio'
  url?: string
  command?: string[]
  headers?: Record<string, string>
  env?: Record<string, string>
  include?: string[]
  exclude?: string[]
  excluded_by_default?: boolean
}

export async function saveMcp(input: NewMcpInput, expectedRevision: string, owner: RuntimeTransport = transport): Promise<void> {
  const res = await owner.request('/mcps', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...input, expected_revision: expectedRevision }),
  })
  if (!res.ok) await configurationWriteError(res, 'save connection')
}

export interface OutlineEntry { index: number; prompt: string; reply: string }

/** Every prompt of a chat with the start of its answer. Empty on runtimes without it (they answer with a one-message page). */
export async function fetchChatOutline(chatName: string): Promise<OutlineEntry[]> {
  const body = await successJson(await runtimeRequest(`/chat/${encodeURIComponent(chatName)}?view=outline&limit=1`)) as { outline?: OutlineEntry[] }
  return Array.isArray(body.outline) ? body.outline : []
}

/** Without the log of every model request, which grows with the chat; older runtimes send it anyway. */
export async function fetchSession(chatName: string): Promise<SessionInfo> {
  return await successJson(await runtimeRequest(`/chat/${encodeURIComponent(chatName)}/session?view=settings`)) as unknown as SessionInfo
}

export async function setSessionSecurityMode(chatName: string, mode: SecurityMode): Promise<SessionInfo> {
  const res = await runtimeRequest(`/chat/${encodeURIComponent(chatName)}/security-mode`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode }),
  })
  if (!res.ok) throw new Error(`Failed to set security mode (${res.status})`)
  return res.json() as Promise<SessionInfo>
}

export async function setSessionCwd(chatName: string, path: string, owner: RuntimeTransport = transport): Promise<SessionInfo> {
  const res = await owner.request(`/chat/${encodeURIComponent(chatName)}/cwd`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path }),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => null) as { error?: string } | null
    const error = new Error(data?.error ?? `Failed to set project directory (${res.status})`)
    throw error
  }
  const session = await res.json() as SessionInfo
  return session
}

export async function setSessionReasoningEffort(
  chatName: string,
  effort: ReasoningEffortChoice,
): Promise<SessionInfo> {
  const res = await runtimeRequest(`/chat/${encodeURIComponent(chatName)}/effort`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ effort }),
  })
  if (!res.ok) throw new Error(`Failed to set reasoning effort (${res.status})`)
  return res.json() as Promise<SessionInfo>
}

/** A subscription plan window as its provider last reported it. */
export interface PlanWindow {
  provider: string
  id: string // five_hour, seven_day, or <minutes>m; after "<group>:" in a group
  /** The models it covers, when a plan has several sets of limits. */
  group?: string
  usedPercent?: number
  resetsAt: number // Unix seconds
  windowMinutes?: number
  reportedAt?: number
}

export interface PlanLimits {
  windows: PlanWindow[]
  /** Providers the runtime could ask; absent on runtimes that only know what turns reported. */
  askable?: string[]
}

/** Asks every connected plan for its windows (seconds, at most once a minute). */
export async function fetchPlanLimits(owner: RuntimeTransport = transport): Promise<PlanLimits> {
  const res = await owner.request('/usage/limits?refresh=1')
  if (res.status === 404) return { windows: [] }
  const data = await successJson(res)
  return {
    windows: Array.isArray(data.windows) ? data.windows as PlanWindow[] : [],
    askable: Array.isArray(data.askable) ? data.askable as string[] : undefined,
  }
}

export async function fetchModels(owner: RuntimeTransport = transport, distro?: string): Promise<ModelCatalog> {
  const res = await owner.request(onSide('/models', distro))
  if (!res.ok) throw new Error(`Failed to fetch models (${res.status})`)
  return res.json() as Promise<ModelCatalog>
}

export async function setSessionModel(
  chatName: string,
  model: string | 'default',
): Promise<SessionInfo> {
  const res = await runtimeRequest(`/chat/${encodeURIComponent(chatName)}/model`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }),
  })
  if (!res.ok) throw new Error(`Failed to set model (${res.status})`)
  return res.json() as Promise<SessionInfo>
}

export async function fetchChats(owner: RuntimeTransport = transport, signal?: AbortSignal): Promise<ChatSession[]> {
  const res = await owner.request('/chats', signal ? { signal } : undefined)
  if (!res.ok) throw new Error(`Failed to fetch chats (${res.status})`)
  const data = await res.json()
  if (!Array.isArray(data.chats)) throw new Error('Invalid chats response')
  return data.chats as ChatSession[]
}

export interface ChatSearchResult extends ChatSession {
  project: string
  snippet: string
  updated_at_ms: number
}

export interface ChatSearchPage {
  chats: ChatSearchResult[]
  total: number
  total_chats: number
  limit: number
  offset: number
}

export async function searchChats(query: string, limit = 20, offset = 0, signal?: AbortSignal, owner: RuntimeTransport = transport): Promise<ChatSearchPage> {
  const params = new URLSearchParams({ q: query, limit: String(limit), offset: String(offset) })
  const res = await owner.request(`/chats/search?${params}`, { signal })
  if (!res.ok) throw new Error(`Failed to search chats (${res.status})`)
  const data = await res.json()
  if (!Array.isArray(data.chats) || !Number.isInteger(data.total) || data.total < 0
    || !Number.isInteger(data.total_chats) || data.total_chats < 0
    || data.chats.some((chat: ChatSearchResult) => typeof chat.name !== 'string'
      || typeof chat.project !== 'string' || typeof chat.snippet !== 'string'
      || !Number.isFinite(chat.updated_at_ms) || Math.abs(chat.updated_at_ms) > 8640000000000000)) throw new Error('Invalid search response')
  return data as ChatSearchPage
}

export async function setSessionAgent(chatName: string, agentName: string | null): Promise<void> {
  const response = await runtimeRequest(`/chat/${encodeURIComponent(chatName)}/agent`, agentName === null
    ? { method: 'DELETE' }
    : { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agent: agentName }) })
  if (!response.ok) await successJson(response)
}

export async function fetchChat(name: string): Promise<Message[]> {
  const data = await successJson(await runtimeRequest(`/chat/${encodeURIComponent(name)}`))
  return Array.isArray(data.messages) ? data.messages as Message[] : []
}

/** Messages in the first page of a chat: about what a reader sees at once. */
export const CHAT_PAGE_SIZE = 20
/** Messages in each older page, loaded while the reader scrolls up. */
export const OLDER_PAGE_SIZE = 40

/** One page of a chat's history: its latest messages, or those before `before`. */
export interface ChatPage {
  messages: Message[]
  /** Older messages exist before this page. */
  hasMore: boolean
  /** History index of the page's first message: the next page's `before`. */
  firstIndex?: number
  revision?: string
}

/**
 * The latest `limit` messages, or the `limit` before history index `before`,
 * leaving out those before `after`.
 * A runtime without paging returns the whole history: a page with nothing more.
 */
export function fetchChatPage(name: string, options: { limit?: number; before?: number; after?: number } = {}): Promise<ChatPage> {
  return requestChatPage(name, options)
}

const openingPages = new WeakMap<RuntimeTransport, Map<string, Promise<ChatPage>>>()

/**
 * The latest page for a chat being opened. Going back and forth between chats
 * joins the request already on its way: the runtime reads a chat for one
 * request at a time, so a new one for every visit waited behind the others.
 */
export function openChatPage(name: string): Promise<ChatPage> {
  const pages = openingPages.get(transport) ?? new Map<string, Promise<ChatPage>>()
  openingPages.set(transport, pages)
  const pending = pages.get(name)
  if (pending) return pending
  const page = requestChatPage(name, {}).finally(() => pages.delete(name))
  pages.set(name, page)
  return page
}

async function requestChatPage(name: string, options: { limit?: number; before?: number; after?: number }): Promise<ChatPage> {
  const query = new URLSearchParams({ limit: String(options.limit ?? (options.before === undefined ? CHAT_PAGE_SIZE : OLDER_PAGE_SIZE)) })
  if (options.before !== undefined) query.set('before', String(options.before))
  if (options.after !== undefined) query.set('after', String(options.after))
  const data = await successJson(await runtimeRequest(`/chat/${encodeURIComponent(name)}?${query}`))
  const messages = Array.isArray(data.messages) ? data.messages as Message[] : []
  const revision = typeof data.history_revision === 'string' ? data.history_revision : undefined
  if (typeof data.has_more !== 'boolean') return { messages, hasMore: false, revision }
  return { messages, hasMore: data.has_more, firstIndex: typeof data.first_index === 'number' ? data.first_index : undefined, revision }
}

export async function forkChat(name: string, throughMessage: number, revision?: string): Promise<string> {
  const response = await runtimeRequest(`/chat/${encodeURIComponent(name)}/fork`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ through_message: throughMessage, history_revision: revision ?? '' }),
  })
  if (!response.ok) throw new Error(await response.text())
  return (await response.json()).chat as string
}

export async function messageImages(name: string, content: string, signal?: AbortSignal): Promise<{ label: string; url: string }[]> {
  const response = await runtimeRequest(`/chat/${encodeURIComponent(name)}/images`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content }), signal,
  })
  if (!response.ok) throw new Error(`Message images are unavailable (${response.status})`)
  return (await response.json()).images
}

export async function deleteChat(name: string, owner: RuntimeTransport = transport): Promise<void> {
  const url = `/chat/${encodeURIComponent(name)}`
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await owner.request(url, { method: 'DELETE' })
      if (res.ok || res.status === 404) return
      throw new Error(`Failed to delete chat (${res.status})`)
    } catch (error) {
      if (attempt === 1 || !(error instanceof TypeError))
        throw error
      await new Promise(resolve => setTimeout(resolve, 250))
    }
  }
}

export async function respondInput(chatName: string, id: string, choice: number): Promise<void> {
  const response = await runtimeRequest(`/chat/${encodeURIComponent(chatName)}/input`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, choice }),
  })
  if (!response.ok) await successJson(response)
}

export async function fetchQueue(chatName: string): Promise<QueueItem[]> {
  const data = await successJson(await runtimeRequest(`/chat/${encodeURIComponent(chatName)}/queue`))
  return Array.isArray(data.items) ? data.items as QueueItem[] : []
}

/** The chat's terminals; empty from runtimes that do not list them. */
export async function fetchTerminals(chatName: string, owner: RuntimeTransport = transport): Promise<TerminalItem[]> {
  const data = await successJson(await owner.request(`/chat/${encodeURIComponent(chatName)}/terminals`))
  return Array.isArray(data.items) ? data.items as TerminalItem[] : []
}

/** What a terminal's output stream sends: its bytes from the start, then its exit. */
export type TerminalStreamEvent =
  | { type: 'terminal_start'; terminal: string; interactive: boolean; size: number }
  | { type: 'terminal_output'; offset: number; data: string }
  | { type: 'terminal_exit'; exit_code: number }

/** Follows a terminal's output, from its first byte, until it exits. */
export function streamTerminal(
  chatName: string,
  terminal: string,
  callbacks: { onEvent: (event: TerminalStreamEvent) => void; onDone: () => void; onError: (error: Error) => void },
  owner: RuntimeTransport = transport,
): () => void {
  const subscription = owner.stream<TerminalStreamEvent>(
    `/chat/${encodeURIComponent(chatName)}/terminals/${encodeURIComponent(terminal)}/stream?offset=0`,
    callbacks,
  )
  return () => subscription.cancel()
}

/** Types into an interactive terminal (a REPL or shell). */
export async function sendTerminalInput(chatName: string, terminal: string, data: string, owner: RuntimeTransport = transport): Promise<void> {
  const bytes = new TextEncoder().encode(data)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  await successJson(await owner.request(`/chat/${encodeURIComponent(chatName)}/terminals/${encodeURIComponent(terminal)}/input`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: btoa(binary) }),
  }))
}

/** Sizes an interactive terminal to the view showing it. */
export async function resizeTerminal(chatName: string, terminal: string, rows: number, columns: number, owner: RuntimeTransport = transport): Promise<void> {
  await successJson(await owner.request(`/chat/${encodeURIComponent(chatName)}/terminals/${encodeURIComponent(terminal)}/size`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rows, columns }),
  }))
}

// One transient session per runtime holds the host's shells: the runtime keeps
// a session that ran a terminal, so a session per shell would pile up.
const shellSessions = new WeakMap<RuntimeTransport, Promise<string>>()
// Names in use on that runtime; a closed shell's name is reused, which
// replaces the finished terminal instead of keeping its output around.
const shellNames = new WeakMap<RuntimeTransport, Set<string>>()

/** Where a host's shells open and what they may write; the runtime's defaults apply otherwise. */
export interface RuntimeShellOptions {
  cwd?: string
  securityMode?: SecurityMode
}

function shellSession(owner: RuntimeTransport, options: RuntimeShellOptions, fresh = false): Promise<string> {
  let session = fresh ? undefined : shellSessions.get(owner)
  if (!session) {
    session = owner.request('/chats/transient', { method: 'POST' }).then(successJson).then(async created => {
      if (typeof created.chat !== 'string' || !created.chat) throw new Error('The runtime did not open a session for the shell.')
      const set = async (path: string, body: object) => successJson(await owner.request(`/chat/${encodeURIComponent(created.chat as string)}/${path}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      }))
      if (options.securityMode) await set('security-mode', { mode: options.securityMode })
      // A folder that is gone leaves the shell in the runtime's own.
      if (options.cwd) await set('cwd', { path: options.cwd }).catch(() => {})
      return created.chat
    })
    shellSessions.set(owner, session)
    session.catch(() => { if (shellSessions.get(owner) === session) shellSessions.delete(owner) })
  }
  return session
}

/**
 * Opens a shell on the current runtime, for a host's terminal panel. It
 * belongs to no chat and writes no transcript; `close` stops it, and so does
 * losing the stream that shows it. `options` count for the runtime's first shell.
 */
export async function openRuntimeShell(rows: number, columns: number, options: RuntimeShellOptions = {}): Promise<{ chat: string; name: string; close: () => Promise<void> }> {
  const owner = transport
  const used = shellNames.get(owner) ?? new Set<string>()
  shellNames.set(owner, used)
  let index = 1
  while (used.has(`shell-${index}`)) index++
  const name = `shell-${index}`
  used.add(name)
  const start = async (chat: string) => owner.request(`/chat/${encodeURIComponent(chat)}/terminals`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, command: '', user_shell: true, rows, columns }),
  })
  try {
    let chat = await shellSession(owner, options)
    let response = await start(chat)
    // The runtime restarted and lost the session: open another.
    if (response.status === 404) {
      chat = await shellSession(owner, options, true)
      response = await start(chat)
    }
    await successJson(response)
    return {
      chat,
      name,
      close: async () => {
        await owner.request(`/chat/${encodeURIComponent(chat)}/terminals/${encodeURIComponent(name)}/stop`, { method: 'POST' }).catch(() => {})
        used.delete(name)
      },
    }
  } catch (error) {
    used.delete(name)
    throw error
  }
}

/**
 * Starts a CLI provider's interactive sign-in inside the active runtime (local or remote)
 * and returns the terminal handle so the UI can attach via AgentTerminalSession.
 */
export async function openProviderLoginTerminal(
  route: '/auth/claude' | '/auth/antigravity',
  rows = 24,
  columns = 80,
): Promise<{ chat: string; name: string; close: () => Promise<void> }> {
  const owner = transport
  const response = await owner.request(route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rows, columns, term: 'xterm-256color' }),
  })
  const payload = await successJson(response) as { chat: string; terminal: string }
  return {
    chat: payload.chat,
    name: payload.terminal,
    close: async () => {
      await owner.request(
        `/chat/${encodeURIComponent(payload.chat)}/terminals/${encodeURIComponent(payload.terminal)}/stop`,
        { method: 'POST' },
      ).catch(() => {})
    },
  }
}

/** Stops one of the chat's terminals; the agent is not sent a notice for it. */
export async function stopTerminal(chatName: string, name: string): Promise<void> {
  await successJson(await runtimeRequest(`/chat/${encodeURIComponent(chatName)}/terminals/${encodeURIComponent(name)}/stop`, { method: 'POST' }))
}

/** Sends a message while the chat is busy: it waits in the chat's queue. */
export async function enqueueMessage(chatName: string, message: string, owner: RuntimeTransport = transport): Promise<string> {
  const data = await successJson(await owner.request(`/chat/${encodeURIComponent(chatName)}/queue`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  }))
  return typeof data.id === 'string' ? data.id : ''
}

/** Takes back one of the user's queued messages (hooks cannot be removed). */
export async function removeQueuedMessage(chatName: string, id: string): Promise<void> {
  await successJson(await runtimeRequest(`/chat/${encodeURIComponent(chatName)}/queue/${encodeURIComponent(id)}`, { method: 'DELETE' }))
}

/** Stops the running turn and runs this queued message next, ahead of waiting hooks. */
export async function steerQueuedMessage(chatName: string, id: string): Promise<void> {
  await successJson(await runtimeRequest(`/chat/${encodeURIComponent(chatName)}/queue/${encodeURIComponent(id)}/steer`, { method: 'POST' }))
}

export async function cancelChat(chatName: string): Promise<void> {
  const response = await runtimeRequest(`/chat/${encodeURIComponent(chatName)}/cancel`, {
    method: 'POST',
  })
  if (!response.ok) await successJson(response)
}

/** Stops one run by its id (any run that has a cancel switch). */
export async function cancelRun(runId: string): Promise<void> {
  const response = await runtimeRequest(`/runs/${encodeURIComponent(runId)}/cancel`, {
    method: 'POST',
  })
  if (!response.ok) await successJson(response)
}

/** Sets the title lists show; the chat keeps its name. Returns the stored title. */
export async function setChatTitle(chatName: string, title: string, owner: RuntimeTransport = transport): Promise<string> {
  const res = await owner.request(`/chat/${encodeURIComponent(chatName)}/title`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  })
  if (!res.ok) throw new Error(`Failed to rename chat (${res.status})`)
  const body = await res.json().catch(() => ({})) as { display_name?: string }
  return body.display_name ?? title
}

/** Pins or unpins a chat; returns when it was pinned (0 when unpinned). */
/** The saved sidebar order. Empty when none is saved or the runtime predates it. */
export async function fetchSidebarOrder(owner: RuntimeTransport = transport): Promise<SidebarOrder> {
  const res = await owner.request('/sidebar/order')
  if (res.status === 404) return { chats: [], projects: [] }
  if (!res.ok) throw new Error(`Failed to load the sidebar order (${res.status})`)
  const data = await res.json() as Partial<SidebarOrder>
  return { chats: data.chats ?? [], projects: data.projects ?? [] }
}

export async function saveSidebarOrder(order: SidebarOrder, owner: RuntimeTransport = transport): Promise<void> {
  const res = await owner.request('/sidebar/order', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(order),
  })
  if (!res.ok) throw new Error(`Failed to save the sidebar order (${res.status})`)
}

export async function setChatPinned(chatName: string, pinned: boolean, owner: RuntimeTransport = transport): Promise<number> {
  const res = await owner.request(`/chat/${encodeURIComponent(chatName)}/pin`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pinned }),
  })
  if (!res.ok) throw new Error(`Failed to ${pinned ? 'pin' : 'unpin'} chat (${res.status})`)
  const body = await res.json().catch(() => ({})) as { pinned_at_ms?: number }
  return body.pinned_at_ms ?? (pinned ? Date.now() : 0)
}

export async function markChatRead(chatName: string, owner: RuntimeTransport = transport): Promise<void> {
  const res = await owner.request(`/chat/${encodeURIComponent(chatName)}/read`, { method: 'PUT' })
  if (!res.ok) throw new Error(`Failed to mark the chat as read (${res.status})`)
}

export async function setChatHooksPaused(chatName: string, paused: boolean, owner: RuntimeTransport = transport): Promise<void> {
  const res = await owner.request(`/chat/${encodeURIComponent(chatName)}/hooks`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paused }),
  })
  if (!res.ok) throw new Error(`Failed to update hooks (${res.status})`)
}

export function streamMessage(
  chatName: string,
  message: string,
  onEvent: (event: SSEEvent) => void,
  onDone: () => void,
  onError: (err: Error) => void,
  agentName?: string,
  securityMode?: SecurityMode,
  reasoningEffort?: ReasoningEffort,
  model?: string,
  replaceLastUser?: string,
  editIdentity?: { index: number; createdAtMs?: number; requestId?: string },
): () => void {
  const body: Record<string, unknown> = { message }
  if (replaceLastUser !== undefined) body.replace_last_user = replaceLastUser
  if (editIdentity) {
    body.replace_last_user_index = editIdentity.index
    body.replace_last_user_created_at_ms = editIdentity.createdAtMs ?? null
    body.replace_last_user_request_id = editIdentity.requestId ?? null
  }
  if (agentName) body.agent = agentName
  if (securityMode) body.security_mode = securityMode
  if (reasoningEffort) body.reasoning_effort = reasoningEffort
  // "default" is a UI/API sentinel that clears an override; it is never a
  // provider model slug and must not leak into an inference request.
  if (model && model !== 'default') body.model = model

  const live = batchText(onEvent)
  const subscription = transport.stream<SSEEvent>(`/chat/${encodeURIComponent(chatName)}`, {
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    onEvent: live.push,
    onDone: () => live.finish(onDone),
    onError: error => { live.stop(); onError(error) },
  })
  return () => { live.stop(); subscription.cancel() }
}

/**
 * Sends a chat's first message without showing the chat: done once the runtime
 * has taken it. The turn goes on there.
 */
export function startChat(owner: RuntimeTransport, chatName: string, message: string,
  options: { agent?: string; security_mode?: SecurityMode; reasoning_effort?: ReasoningEffort; model?: string }): Promise<void> {
  return new Promise((resolve, reject) => {
    owner.stream<SSEEvent>(`/chat/${encodeURIComponent(chatName)}`, {
      init: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, ...options }) },
      onEvent: event => event.type === 'error' ? reject(new Error(event.message)) : resolve(),
      onDone: resolve,
      onError: reject,
    })
  })
}

// Reconnect to a turn that is still streaming on the server.
// Replays every event from the beginning of that turn so the caller can
// rebuild the assistant message. Calls onNotFound if there is no active turn
// (HTTP 204/404), or if any network error occurs.
export function reconnectStream(
  chatName: string,
  onEvent: (event: SSEEvent) => void,
  onDone: () => void,
  onNotFound: () => void,
): () => void {
  const live = batchText(onEvent, { replay: true })
  const subscription = transport.stream<SSEEvent>(
    `/chat/${encodeURIComponent(chatName)}/stream`,
    {
      completeStatuses: [204, 404],
      onCompleteStatus: onNotFound,
      onEvent: live.push,
      onDone: () => live.finish(onDone),
      onError: () => { live.stop(); onNotFound() },
    },
  )
  return () => { live.stop(); subscription.cancel() }
}

export function streamHookEvents(
  chatName: string,
  onEvent: (event: HookSSEEvent) => void,
  onError: (err: Error) => void,
): () => void {
  const live = batchText(onEvent, { replay: true })
  const subscription = transport.stream<HookSSEEvent>(
    `/chat/${encodeURIComponent(chatName)}/events`,
    { onEvent: live.push, onError: error => { live.stop(); onError(error) } },
  )
  return () => { live.stop(); subscription.cancel() }
}

// Streams status for every active run so activity indicators can update in
// sidebars without polling. The connection is re-established after a short
// delay if the daemon or network drops it.
export function streamRunStatus(
  onEvent: (event: RunStatusEvent) => void,
  onError: (err: Error) => void,
  owner: RuntimeTransport = transport,
): () => void {
  const subscription = owner.reconnectingStream<RunStatusEvent>('/runs/events', {
    // The app shows "No connection" from this stream: notice a recovery soon.
    retryDelayMs: 250,
    maxRetryDelayMs: 4000,
    retryBackoffFactor: 2,
    // The runtime sends a heartbeat every 2 seconds.
    silentAfterMs: 10_000,
    onEvent,
    onError,
  })
  return () => subscription.cancel()
}

export async function fetchWorkspaceChange(id: string): Promise<WorkspaceChange> {
  const response = await runtimeRequest(`/changes/${encodeURIComponent(id)}`)
  const body = await response.json()
  if (!response.ok || body.error) throw new Error(body.error ?? `HTTP ${response.status}`)
  return body.change as WorkspaceChange
}

/** One file's net patch across a run of its changes (needs a runtime with /changes/combined). */
export async function fetchCombinedChangePatch(from: string, to: string): Promise<string> {
  const response = await runtimeRequest(`/changes/combined?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
  const data = await response.json().catch(() => ({})) as { patch?: string; error?: string }
  if (!response.ok || typeof data.patch !== 'string') throw new Error(data.error ?? `Failed to combine changes (${response.status})`)
  return data.patch
}

export async function fetchWorkspaceChanges(chat?: string): Promise<WorkspaceChange[]> {
  const query = chat ? `?chat=${encodeURIComponent(chat)}` : ''
  const response = await runtimeRequest(`/changes${query}`)
  const body = await response.json()
  if (!response.ok || body.error) throw new Error(body.error ?? `HTTP ${response.status}`)
  return Array.isArray(body.changes) ? body.changes as WorkspaceChange[] : []
}

async function workspaceResponse(response: Response, action: string): Promise<Record<string, unknown>> {
  const raw = await response.text()
  let body: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>
  } catch { /* Older runtimes may answer with an empty or non-JSON 404. */ }
  if (!response.ok || body.error) {
    const message = typeof body.error === 'string'
      ? body.error
      : response.status === 404
        ? `${action} is unavailable in this workspace runtime (404). Restart the workspace after its runtime update.`
        : `${action} failed (HTTP ${response.status})`
    throw new Error(message)
  }
  return body
}

export async function fetchWorkspaceFiles(path = '.'): Promise<WorkspaceFileEntry[]> {
  const response = await runtimeRequest(`/workspace/files?path=${encodeURIComponent(path)}`)
  const body = await workspaceResponse(response, 'Workspace file listing')
  return Array.isArray(body.entries) ? body.entries as WorkspaceFileEntry[] : []
}

export async function fetchWorkspaceFile(path: string): Promise<WorkspaceFileContent> {
  const response = await runtimeRequest(`/workspace/file?path=${encodeURIComponent(path)}`)
  return await workspaceResponse(response, 'Workspace file preview') as unknown as WorkspaceFileContent
}

/** A file's bytes; `limit` refuses larger ones before reading them. */
export async function downloadWorkspaceFile(path: string, limit = Infinity): Promise<Blob> {
  const response = await runtimeRequest(`/workspace/raw?path=${encodeURIComponent(path)}`)
  if (!response.ok) await workspaceResponse(response, 'Opening this file')
  if (Number(response.headers.get('content-length') ?? 0) > limit) {
    void response.body?.cancel()
    throw new Error('This file is too large to show.')
  }
  return response.blob()
}

/** Renames a file or folder in place and returns its new path. */
export async function renameWorkspaceEntry(path: string, name: string): Promise<string> {
  const response = await runtimeRequest('/workspace/rename', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, name }),
  })
  return String((await workspaceResponse(response, 'Renaming')).path)
}

export async function saveWorkspaceFile(path: string, content: string, expectedContent: string): Promise<WorkspaceFileContent> {
  const response = await runtimeRequest('/workspace/file', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, content, expected_content: expectedContent }),
  })
  return await workspaceResponse(response, 'Workspace file save') as unknown as WorkspaceFileContent
}

export async function mutateWorkspaceChange(
  id: string,
  action: 'revert' | 'unrevert',
): Promise<WorkspaceChange> {
  const response = await runtimeRequest(
    `/changes/${encodeURIComponent(id)}/${action}`,
    { method: 'POST' },
  )
  const body = await response.json()
  if (!response.ok || body.error) throw new Error(body.error ?? `HTTP ${response.status}`)
  return body.change as WorkspaceChange
}

export async function fetchSystemPrompt(chat: string): Promise<SystemPromptPayload> {
  const response = await runtimeRequest(`/chat/${encodeURIComponent(chat)}/system-prompt`)
  const body = await response.json()
  if (!response.ok || body.error) throw new Error(body.error ?? `HTTP ${response.status}`)
  return body as SystemPromptPayload
}
