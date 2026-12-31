import { createMockWorkspace } from './mockWorkspace'
import { previewCommandResult, previewCommands } from './mockCommands'
import previewImage from '../assets/nubols-static-desktop-sm.webp'
import { messageAttachments } from '../lib/messageAttachments'
import type {
  AgentInfo,
  CapabilityCatalog,
  ChatSession,
  McpInfo,
  Message,
  ModelCatalog,
  RunStatusEvent,
  SSEEvent,
  SessionInfo,
} from '#nubols/lib/api'
import type {
  RuntimeReconnectOptions,
  RuntimeStreamOptions,
  RuntimeSubscription,
  RuntimeTransport,
} from '#nubols/runtime/transport'

const previewChat = 'preview-design-system'

export const mockRuntimePreviewModes = [
  'workspace',
  'session',
  'empty',
  'unavailable',
  'agents',
  'capabilities',
  'settings',
  'dialog',
  'events',
  'approval',
  'activity',
  'streaming',
] as const

export type MockRuntimePreviewMode = typeof mockRuntimePreviewModes[number]

export interface MockRuntimePreview {
  transport: RuntimeTransport
  workspaceProps: {
    initialView?: 'sessions' | 'agents' | 'connections'
    initialChat?: string | null
    initialAgentBuilder?: boolean
    initialDeleteChat?: string | null
  }
}

export const mockRuntimePreviewViewports = {
  mobile: { width: 375, height: 812 },
  narrow: { width: 768, height: 1024 },
  desktop: { width: 1280, height: 800 },
} as const

export const mockRuntimeBaselineScenarios = [
  { id: 'default-workspace', mode: 'workspace', viewport: 'desktop' },
  { id: 'populated-session', mode: 'session', viewport: 'desktop' },
  { id: 'empty-workspace', mode: 'empty', viewport: 'desktop' },
  { id: 'runtime-unavailable', mode: 'unavailable', viewport: 'desktop' },
  { id: 'agent-settings', mode: 'settings', viewport: 'desktop' },
  { id: 'delete-dialog', mode: 'dialog', viewport: 'desktop' },
  { id: 'chat-events', mode: 'events', viewport: 'desktop' },
  { id: 'tool-approval', mode: 'approval', viewport: 'desktop' },
  { id: 'tool-activity', mode: 'activity', viewport: 'desktop' },
  { id: 'narrow-workspace', mode: 'workspace', viewport: 'narrow' },
  { id: 'mobile-workspace', mode: 'workspace', viewport: 'mobile' },
] as const satisfies ReadonlyArray<{
  id: string
  mode: MockRuntimePreviewMode
  viewport: keyof typeof mockRuntimePreviewViewports
}>

export function isMockRuntimePreviewMode(value: string | null): value is MockRuntimePreviewMode {
  return value !== null && mockRuntimePreviewModes.includes(value as MockRuntimePreviewMode)
}

const chats: ChatSession[] = [
  {
    name: previewChat,
    display_name: 'Refine the design system',
    agent: 'Frontend',
    cwd: '/workspace/nubols-frontend',
    workspace_root: '/workspace',
    has_hooks: true,
  },
  // Subagents follow their parent in tree order, as the runtime lists them.
  {
    name: 'sub-global-config', display_name: 'Own the /config global settings', agent: 'Default', kind: 'subagent',
    parent_chat: previewChat, depth: 1, last_child: false, cwd: '/workspace/nubols-frontend', workspace_root: '/workspace',
  },
  {
    name: 'sub-usage-view', display_name: 'Redesign the usage card', agent: 'Frontend', kind: 'subagent',
    parent_chat: previewChat, depth: 1, last_child: true, cwd: '/workspace/nubols-frontend', workspace_root: '/workspace',
  },
  {
    name: 'sub-usage-review', display_name: 'Review chart contrast', agent: 'Default', kind: 'subagent',
    parent_chat: 'sub-usage-view', depth: 2, last_child: true, cwd: '/workspace/nubols-frontend', workspace_root: '/workspace',
  },
  {
    name: 'preview-runtime-api',
    display_name: 'Document the Runtime API',
    unread: true,
    agent: 'Default',
    cwd: '/workspace/nubols-agent',
    workspace_root: '/workspace',
  },
  {
    name: 'preview-release-notes',
    display_name: 'Draft the release notes',
    agent: 'Default',
    cwd: '/workspace/nubols-agent',
    workspace_root: '/workspace',
    pinned_at_ms: 1,
  },
]

let sidebarOrder = { chats: [] as string[], projects: [] as string[] }
let previewSubagents = false
let previewSendMessages = false
let previewHideThinking = true

const agents: AgentInfo[] = [
  {
    name: 'Frontend',
    description: 'Builds and reviews Nubols product interfaces.',
    icon: 'palette',
    model: 'gpt-5.2-codex',
    reasoning_effort: 'medium',
    security_mode: 'sandbox',
    skills: ['frontend-design'],
    mcp: ['github'],
    hooks: ['design-review'],
    tools: {
      read_file: 'allow', search_files: 'allow', list_files: 'allow', web_fetch: 'allow', web_search: 'allow',
      load_skill: 'allow', edit_file: 'ask', bash: 'ask', terminal: 'ask', create_subagent: 'deny',
    },
  },
  {
    name: 'Runtime',
    description: 'Works on the local C++ runtime and HTTP API.',
    icon: 'terminal',
    model: 'gpt-5.2-codex',
    reasoning_effort: 'high',
  },
]

const mcps: McpInfo[] = [
  {
    name: 'github',
    description: 'Repository issues, pull requests, and source context.',
    transport: 'http',
    url: 'https://api.githubcopilot.com/mcp',
    excluded_by_default: false,
    loaded: true,
    tools: 12,
  },
]

const models: ModelCatalog = {
  default_model: 'gpt-5.2-codex',
  models: [
    { slug: 'gpt-5.2-codex', display_name: 'GPT-5.2 Codex', reasoning_efforts: ['low', 'medium', 'high', 'xhigh'] },
    { slug: 'gpt-5.1-codex-mini', display_name: 'GPT-5.1 Codex mini', reasoning_efforts: ['low', 'medium'] },
    // Enough more that the picker's list scrolls.
    { slug: 'gpt-5.2', display_name: 'GPT-5.2', reasoning_efforts: ['low', 'medium', 'high'] },
    { slug: 'gpt-5.1-codex', display_name: 'GPT-5.1 Codex', reasoning_efforts: ['low', 'medium', 'high'] },
    { slug: 'gpt-5.1', display_name: 'GPT-5.1', reasoning_efforts: ['low', 'medium', 'high'] },
    { slug: 'gpt-5-codex', display_name: 'GPT-5 Codex', reasoning_efforts: ['low', 'medium', 'high'] },
    { slug: 'gpt-5', display_name: 'GPT-5', reasoning_efforts: ['minimal', 'low', 'medium', 'high'] },
    { slug: 'gpt-5-mini', display_name: 'GPT-5 mini', reasoning_efforts: ['low', 'medium'] },
    { slug: 'gpt-5-nano', display_name: 'GPT-5 nano' },
    { slug: 'o4-mini', display_name: 'o4-mini', reasoning_efforts: ['low', 'medium', 'high'] },
    { slug: 'o3', display_name: 'o3', reasoning_efforts: ['low', 'medium', 'high'] },
    { slug: 'gpt-4.1', display_name: 'GPT-4.1' },
  ],
  // A connected subscription, so the account menu shows Usage.
  providers: [{ id: 'codex', display_name: 'Codex', configured: true }],
}

const planWindows = [
  { provider: 'codex', id: 'five_hour', usedPercent: 18, resetsAt: Math.floor(Date.now() / 1000) + 2 * 3600 },
  { provider: 'codex', id: 'seven_day', usedPercent: 34, resetsAt: Math.floor(Date.now() / 1000) + 4 * 86_400 },
]

const capabilities: CapabilityCatalog = {
  mcps,
  skills: [
    {
      name: 'frontend-design',
      description: 'Product UI implementation and review guidance.',
      content: '# Frontend design',
      scope: 'workspace',
    },
  ],
  commands: [],
  hooks: [
    {
      name: 'design-review',
      event: 'webhook',
      prompt: 'Review the latest interface change.',
    },
  ],
  rules: [],
  tools: [
    { name: 'shell', description: 'Run commands in the workspace.' },
  ],
}

const session: SessionInfo = {
  chat: previewChat,
  agent: 'Frontend',
  model: models.default_model,
  reasoning_effort: 'medium',
  security_mode: 'default',
  workspace_root: '/workspace',
  cwd: '/workspace/nubols-frontend',
  mcp: ['github'],
  skills: ['frontend-design'],
}

const approvalRun = {
  id: 'preview-approval', chat: previewChat, parent: null, source: 'http',
  label: 'Run Bash', status: 'needs_input',
  input_prompt: 'Allow tool: Bash\n\nRun the test suite before editing these files?',
  input_options: ['Allow', 'Deny'], started_at_ms: 1_770_000_000_000,
  updated_at_ms: 1_770_000_001_000, cancellable: true,
} satisfies import('#nubols/lib/api').RunInfo

const messages: Message[] = [
  {
    role: 'user',
    content: 'Audit the workspace controls and propose the first production patch.',
    created_at_ms: 1_770_000_000_000,
  },
  {
    role: 'assistant',
    content: 'I mapped the duplicated controls and prepared a token-first migration order.',
    tool_calls: [
      {
        id: 'preview-tool-call',
        name: 'shell',
        args: { command: 'bun test' },
        result: { exit_code: 0, output: '42 pass\n0 fail' },
        display: {
          label: 'Run tests',
          primary: 'bun test',
          kind: 'command',
        },
      },
    ],
    created_at_ms: 1_770_000_002_000,
    completed_at_ms: 1_770_000_006_000,
  },
  { role: 'user', content: 'Which controls change, and how? [Image 1]\n\nAttached files:\n[Image 1]\t/workspace/attachments/design-preview.webp', created_at_ms: 1_770_000_010_000 },
  {
    role: 'assistant',
    content: [
      'The same control needs a different treatment in each place:',
      '',
      '| Control | Sidebar | Composer | Settings |',
      '| --- | --- | --- | --- |',
      '| Model picker | Hidden | Compact menu with provider groups | Full list with defaults |',
      '| Security mode | Hidden | Icon button | Segmented control with descriptions |',
      '| Project folder | Session groups | Folder chip | Not shown |',
      '',
      'The first patch moves the model picker onto shared tokens.',
    ].join('\n'),
    created_at_ms: 1_770_000_011_000,
    completed_at_ms: 1_770_000_013_000,
  },
]

const eventMessages: Message[] = [
  { role: 'user', content: 'Review the new candidate and keep the conversation concise.' },
  { role: 'assistant', content: 'I reviewed the role requirements and the earlier candidate notes.' },
  { role: 'event', event: 'compaction', content: 'Text compacted' },
  {
    role: 'event', hook: 'gmail', source: 'New message from recruiting@company.test',
    content: 'A new application arrived. I am comparing it with the open frontend role.',
    tool_calls: [{
      id: 'preview-hook-tool', name: 'read_file', args: { path: 'applications/alex-morgan-cv.pdf' },
      result: { ok: true }, display: { label: 'Read file', primary: 'applications/alex-morgan-cv.pdf', kind: 'command' },
    }],
  },
]

let previewCall = 0
function call(name: string, args: Record<string, unknown>, result: Record<string, unknown> = { ok: true }) {
  return { id: `preview-call-${++previewCall}`, name, args, result }
}
const read = (path: string) => call('read_file', { path }, { content: '…' })
const search = (pattern: string) => call('search_files', { pattern }, { matches: [] })

// Each preview file's net change, served for one edit or a combined run.
const previewPatches: Record<string, string> = {
  'nubols-agent/include/tui/selector.hpp': `@@ -83,6 +83,7 @@ struct SettingRow {
     std::optional<long long> maximum;
     long long step = 1;
     std::string unit = "tokens";
+    std::vector<std::string> choices = {};
 };
 `,
  'nubols-agent/src/tui/selector.cc': `@@ -277,7 +277,7 @@ static LiveRenderFrame render_live_rows(
 // ---- Input reading ----
 
 enum class Key { Up, Down, Left, Right, Toggle, Enter, Escape, Cancel, Other };
-enum class LiveKey { Up, Down, Enter, Cancel, Stop, Hooks, Scope, Default, Refresh, Other };
+enum class LiveKey { Up, Down, Left, Right, Enter, Cancel, Stop, Hooks, Scope, Default, Refresh, Other };
 
 static int timed_byte(int fd, unsigned char& byte, int timeout_ms) {
     fd_set set;
@@ -805,7 +805,9 @@ std::vector<SettingRow> settings_select(
             const auto& setting = checked[i];
             row.title = setting.label;
-            if (setting.enabled && setting.show_value && setting.numeric) {
+            if (!setting.choices.empty())
+                row.status = "< " + setting.choices.at(static_cast<size_t>(setting.value)) + " >";
+            else if (setting.enabled && setting.show_value && setting.numeric) {
                 auto value = std::to_string(setting.value);
`,
  'nubols-agent/src/tui/commands.cc': `@@ -1095,7 +1095,7 @@ void register_builtin_commands() {
                       }});
 
-    register_command({"config", "Configure session limits and hooks",
+    register_command({"config", "Configure global defaults",
                       [](json& messages, const std::string& args, std::string& history_revision) {
@@ -1614,6 +1614,12 @@ void register_builtin_commands() {
                               std::string saved;
+                              const auto result = tui::live_select_rows(
+                                  "Effort (↕) [Enter select · Ctrl+D set default · Esc to exit]:",
+                                  [&] { return rows; }, 120, 0, false, {},
+                                  [&](int index, char action) {
+                                      if (action != 'd' || index <= 0) return;
+                                  });
                               if (!saved.empty())
`,
  'nubols-agent/src/hooks/hooks_runner.cc': `@@ -52,6 +52,9 @@ std::vector<std::string> hook_targets(
     std::vector<std::string> targets;
+    // /config can turn hooks off for every chat.
+    if (!load_config().value("hooks_enabled", true))
+        return targets;
 
     if (!hook_name.empty()) {
`,
}
const edit = (path: string) => {
  const id = `preview-change-${previewCall + 1}`
  return call('edit_file', { path, old_string: 'a', new_string: 'b' },
    { ok: true, change: { id, path, operation: 'modify', status: 'applied', patch: previewPatches[path] ?? '' } })
}
const changeIdPath = new Map<string, string>()
function rememberChanges(list: Message[]) {
  for (const message of list)
    for (const toolCall of message.tool_calls ?? []) {
      const change = (toolCall.result as { change?: { id: string; path: string } } | undefined)?.change
      if (change) changeIdPath.set(change.id, change.path)
    }
}

// A long agent turn and every kind of hook, for the grouped tool rows and hook rows.
const activityMessages: Message[] = [
  { role: 'user', content: 'Make /config global and let /effort set the default, like /models.' },
  {
    role: 'assistant',
    content: 'Let me look at how the pickers read keys and where `/config` saves its values.',
    tool_calls: [
      read('nubols-agent/src/tui/selector.cc'), read('nubols-agent/src/session/session.cc'), read('nubols-agent/src/tui/selector.cc'),
      search("enum class LiveKey|LiveKey read_|case 'C'|case 'D'"), search('dispatch_session_command|configure_session'),
      read('nubols-agent/src/runtime/configuration/configuration.cc'), search('dispatch_session_command|enum class SecurityMode'),
      read('nubols-agent/include/runtime/configuration/commands.hpp'),
      call('create_subagent', { name: 'global-config', task: 'Own the /config global settings.' }, { ok: true, chat: 'sub-global-config' }),
    ],
  },
  {
    role: 'assistant',
    content: 'The settings menu needs a row that cycles through choices for the security mode. Updating the selector first.',
    tool_calls: [
      read('nubols-agent/src/tui/commands.cc'), read('nubols-agent/src/tui/selector.cc'),
      edit('nubols-agent/include/tui/selector.hpp'),
      ...Array.from({ length: 8 }, () => edit('nubols-agent/src/tui/selector.cc')),
    ],
  },
  {
    role: 'assistant',
    content: 'Next, `/effort` gets the same Ctrl+D default as `/models`.',
    tool_calls: [
      search('valid_reasoning_effort|reasoning_efforts'), read('nubols-agent/src/remote/model_catalog.cc'),
      ...Array.from({ length: 4 }, () => edit('nubols-agent/src/tui/commands.cc')),
      call('bash', { cmd: 'make -j2 test' }, { exit_code: 0, output: 'suite 0' }),
    ],
  },
  {
    role: 'assistant',
    content: '`/config` now edits global defaults, including the security mode and **Hide thinking**, and Ctrl+D in `/effort` saves the default effort. The full suite passes.',
  },
  {
    role: 'event', event: 'subagent', ok: false, source: 'subagent:sub-global-config#1',
    content: "Subagent 'sub-global-config' reached terminal state 'failed'.\n\nTask:\nOwn `/config` global settings implementation and TUI /config menu (but not adjacent /effort,/models which I edit using independent tool spans), including tests for config. Coordinate via shared plan: save global `security` top-level; shared-defaults agent handles inheriting security and global settings in session/desktop; please handle old /config fields as global defaults too as requested, preserve configure_session API for explicit overrides.",
  },
  {
    role: 'event', event: 'terminal', ok: true, source: 'terminal:1',
    content: "Terminal 'bash-1' finished: exit 0 after 3m 2s, 181 lines of output.\nCommand: for i in $(seq 0 180); do echo $i; sleep 1; done\nLast lines:\n178\n179\n180",
  },
  { role: 'event', hook: 'nightly-tests', source: 'cron', content: 'Run the nightly test suite and report any failures.' },
  { role: 'event', hook: 'inbox', source: 'telegram', content: 'New Telegram message from Sam: can you check why the deploy failed?' },
  { role: 'event', hook: 'github-push', source: 'webhook:/webhook/github', content: 'A push to main arrived: 3 commits by Alex.' },
  {
    role: 'assistant',
    content: 'The push touched the hook runner, so I am checking how hooks are switched off.',
    tool_calls: [read('nubols-agent/docs/hooks.md'), search('hook_targets'), read('nubols-agent/src/hooks/hooks_runner.cc'), edit('nubols-agent/src/hooks/hooks_runner.cc')],
  },
]
rememberChanges(activityMessages)

// A live turn for the activity preview's Replay button: one tool call every
// two seconds, several of them edits to the same file, so the groups and
// the combined diff can be watched as they form.
function replayTurn(): (SSEEvent | { delay: number } | { save: Message[] })[] {
  const calls = [
    read('nubols-agent/src/tui/commands.cc'), read('nubols-agent/src/tui/commands.cc'),
    read('nubols-agent/src/tui/selector.cc'), read('nubols-agent/src/remote/model_catalog.cc'),
    search('register_command\\(\\{"effort"'),
    edit('nubols-agent/src/tui/commands.cc'), edit('nubols-agent/src/tui/commands.cc'),
    edit('nubols-agent/include/tui/selector.hpp'),
    call('bash', { cmd: 'make -j2 test' }, { exit_code: 0, output: 'suite 0' }),
  ]
  rememberChanges([{ role: 'assistant', content: '', tool_calls: calls }])
  const steps: (SSEEvent | { delay: number } | { save: Message[] })[] = [{ type: 'text', content: 'Replaying a turn: one tool call every two seconds.\n\n' }]
  for (const toolCall of calls) {
    steps.push({ delay: 2000 }, { type: 'tool_call', id: toolCall.id, name: toolCall.name, args: toolCall.args },
      { delay: 500 }, { type: 'tool_result', id: toolCall.id, name: toolCall.name, result: toolCall.result })
  }
  const closing = 'Both edits to `commands.cc` now read as one diff.'
  steps.push({ delay: 2000 }, { type: 'text', content: closing })
  // Like a runtime, the finished turn stays in the chat's history.
  steps.push({ save: [
    { role: 'user', content: 'Replay a live turn' },
    { role: 'assistant', content: 'Replaying a turn: one tool call every two seconds.', tool_calls: calls },
    { role: 'assistant', content: closing },
  ] })
  return steps
}

// The streaming preview: a session long enough to scroll, two /usage results,
// and a turn that thinks, reads two files and then streams its answer in
// uneven chunks, the way providers deliver text.
function usageDays(days: number, costs = false): Message {
  const today = new Date()
  const daily = Array.from({ length: days }, (_, index) => {
    const date = new Date(today)
    date.setDate(today.getDate() - (days - 1 - index))
    const active = index >= days - 3 || index % 4 === 1
    const scale = active ? (0.35 + ((index * 37) % 11) / 11) * (index === days - 1 ? 1.6 : 1) : 0
    const tokens = Math.round(4_800_000 * scale)
    const cached = Math.round(tokens * 0.46)
    const output = Math.round(tokens * 0.004)
    const requests = active ? 40 + ((index * 13) % 90) : 0
    const unknown = index === days - 2 ? 3 : 0
    return {
      date: date.toISOString().slice(0, 10), requests, measured_requests: requests - unknown,
      tokens, input: tokens - output, output, cached,
      estimated_api_cost: Math.round(tokens / 1_000_000 * 2.1 * 100) / 100,
      priced_requests: active ? requests - unknown - 5 : 0, unknown_pricing_requests: unknown,
      subscription_requests: active ? 5 : 0, missing_usage_requests: unknown,
    }
  })
  return { role: 'command', command: 'usage', content: '', format: 'usage', data: { days, costs, currency: 'USD', daily } }
}

const streamingMessages: Message[] = [
  ...messages,
  { role: 'user', content: '/usage', command: 'usage', command_input: true },
  usageDays(7),
  { role: 'user', content: '/usage 30d', command: 'usage', command_input: true },
  usageDays(30),
  { role: 'user', content: '/usage 300d', command: 'usage', command_input: true },
  usageDays(300),
]

function streamingTurn(): (SSEEvent | { delay: number } | { save: Message[] })[] {
  const first = read('nubols-frontend/src/components/chat/MessageBubble.tsx')
  const second = read('nubols-frontend/src/components/chat/MessageList.tsx')
  const answer = [
    'Both files', ' agree on', ' the cause.', ' The text block', ' re-renders its', ' Markdown every', ' 50 ms,',
    ' so each new chunk appears at once instead of easing in. When a provider sends a large chunk, the whole sentence lands in a single frame, which is what makes long answers feel jumpy.',
    '\n\nThe fix', ' keeps the', ' Markdown parse', ' but reveals', ' words at', ' a steady', ' pace,', ' each one', ' fading in.',
    ' Large chunks are spread over a few frames so they still read word by word, and the pace catches up when the backlog grows.',
  ]
  return [
    { delay: 1800 },
    { type: 'tool_call', id: first.id, name: first.name, args: first.args },
    { delay: 450 },
    { type: 'tool_result', id: first.id, name: first.name, result: first.result },
    { delay: 350 },
    { type: 'tool_call', id: second.id, name: second.name, args: second.args },
    { delay: 1200 },
    { type: 'tool_result', id: second.id, name: second.name, result: second.result },
    { delay: 700 },
    ...answer.flatMap((content, index) => [{ type: 'text', content } as SSEEvent, { delay: index === 7 || index === 18 ? 420 : 70 }]),
    { save: [
      { role: 'user', content: 'Replay a live turn' },
      { role: 'assistant', content: '', tool_calls: [first, second] },
      { role: 'assistant', content: answer.join('') },
    ] },
  ]
}

function json(data: unknown, init?: ResponseInit): Response {
  return Response.json(data, init)
}

function normalizedPath(path: string): string {
  return new URL(path, 'https://preview.nubols.local').pathname
}

function createSubscription(run: () => void): RuntimeSubscription {
  let cancelled = false
  queueMicrotask(() => {
    if (!cancelled) run()
  })
  return { cancel: () => { cancelled = true } }
}

function sessionFor(chat: string): SessionInfo {
  return { ...session, chat }
}

/**
 * Deterministic, backend-free transport for development previews and visual tests.
 * It mounts the real RuntimeWorkspace; it is not a parallel demo application.
 */
export function createMockRuntimeTransport(mode: MockRuntimePreviewMode = 'workspace'): RuntimeTransport {
  const history = structuredClone(mode === 'events' ? eventMessages : mode === 'activity' ? activityMessages : mode === 'streaming' ? streamingMessages : messages)
  const attachments = new Map<string, string>([['/workspace/attachments/design-preview.webp', previewImage]])
  const workspaceRequest = createMockWorkspace(previewChat, () => [...changeIdPath].map(([id, path]) => ({ id, path, session: previewChat, run_id: 'preview-investigation', operation: 'modify', status: 'applied', patch: previewPatches[path] ?? '' })))
  let attachmentId = 0
  const commandState = { effort: 'medium', security: 'default' }
  const request = async (path: string, init?: RequestInit): Promise<Response> => {
    const route = normalizedPath(path)
    const method = init?.method?.toUpperCase() ?? 'GET'
    const workspaceResponse = workspaceRequest(path, init)
    if (workspaceResponse) return workspaceResponse

    if (route === '/health' || route === '/health/ready') {
      return mode === 'unavailable'
        ? json({ ok: false }, { status: 503 })
        : json({ ok: true })
    }
    if (route === '/chats') return json({
      chats: mode === 'empty' ? [] : chats.map(chat =>
        mode === 'approval' && chat.name === previewChat
          ? { ...chat, run: approvalRun }
          : chat),
    })
    if (route === '/chats/search') {
      const params = new URL(path, 'https://preview.nubols.local').searchParams
      const query = (params.get('q') ?? '').toLowerCase().trim()
      const limit = Number(params.get('limit') ?? 20)
      const offset = Number(params.get('offset') ?? 0)
      const all = (mode === 'empty' ? [] : chats).map(chat => ({
        ...chat, project: 'Workspace', snippet: '…settled on the spacing, the type scale and the colors for each part of the reusable design system.', updated_at_ms: 1700000000000,
      }))
      const found = all.filter(chat => query.split(/\s+/).every(term => `${chat.name} ${chat.display_name ?? ''} ${chat.project} ${chat.snippet}`.toLowerCase().includes(term)))
      return json({ chats: found.slice(offset, offset + limit), total: found.length, total_chats: all.length, limit, offset })
    }
    if (route === '/configuration/defaults') {
      if (method === 'PATCH') {
        const changes = JSON.parse(String(init?.body ?? '{}')) as { subagents?: boolean; send_message?: boolean; hide_thinking?: boolean }
        if (typeof changes.subagents === 'boolean') previewSubagents = changes.subagents
        if (typeof changes.send_message === 'boolean') previewSendMessages = changes.send_message
        if (typeof changes.hide_thinking === 'boolean') previewHideThinking = changes.hide_thinking
      }
      return json({ model: models.default_model, reasoning_effort: 'medium', security_mode: 'default', hide_thinking: previewHideThinking, subagents: previewSubagents, send_message: previewSendMessages })
    }
    if (route === '/agents') return json({
      default: {
        name: 'Default',
        description: 'General-purpose local agent.',
        icon: '',
        model: models.default_model,
        reasoning_effort: 'medium',
        is_default: true,
      },
      agents,
    })
    if (route === '/mcps') return json({ mcps })
    if (route === '/models') return json(models)
    if (route === '/commands') return json({ commands: previewCommands })
    const entryMatch = route.match(/^\/configuration\/entries\/(hooks|mcps)\/([^/]+)$/)
    if (entryMatch && method === 'GET') {
      const name = decodeURIComponent(entryMatch[2])
      const value = capabilities[entryMatch[1] as 'hooks' | 'mcps'].find(item => item.name === name)
      return json({ value: value ?? {}, revision: value ? 'preview' : 'missing',
        exists: Boolean(value), source: 'preview', shared_revision: 'preview-shared' })
    }
    const documentMatch = route.match(/^\/configuration\/documents\/(agents|skills|rules|commands)\/([^/]+)$/)
    if (documentMatch && method === 'GET') {
      const kind = documentMatch[1]
      const name = decodeURIComponent(documentMatch[2])
      const agent = kind === 'agents' ? agents.find(item => item.name === name) : undefined
      const file = kind !== 'agents' ? capabilities[kind as 'skills' | 'rules' | 'commands'].find(item => item.name === name) : undefined
      return json({ content: file?.content ?? agent?.prompt ?? '', revision: agent || file ? 'preview' : 'missing',
        exists: Boolean(agent || file), source: 'preview',
        ...(agent ? { agent } : {}), ...(kind === 'skills' && file ? { skill: file } : {}) })
    }
    if (route === '/capabilities') return json(capabilities)

    if (route === '/changes/combined') {
      const file = changeIdPath.get(new URL(path, 'https://preview.nubols.local').searchParams.get('from') ?? '')
      return file ? json({ ok: true, path: file, patch: previewPatches[file] ?? '' }) : json({ error: 'change not found' }, { status: 404 })
    }
    const changeMatch = route.match(/^\/changes\/([^/]+)$/)
    if (changeMatch && changeIdPath.has(changeMatch[1])) {
      const file = changeIdPath.get(changeMatch[1])!
      return json({ ok: true, change: { id: changeMatch[1], path: file, operation: 'modify', status: 'applied', patch: previewPatches[file] ?? '' } })
    }

    const sessionMatch = route.match(/^\/chat\/([^/]+)\/session$/)
    if (sessionMatch) return json(sessionFor(decodeURIComponent(sessionMatch[1])))

    const chatMatch = route.match(/^\/chat\/([^/]+)$/)
    if (chatMatch && method === 'GET') {
      return json({
        messages: decodeURIComponent(chatMatch[1]) === previewChat
          ? history.map((message, index) => ({ ...message, history_start_index: index, history_end_index: index }))
          : [],
      })
    }

    if (/^\/chat\/[^/]+\/images$/.test(route) && method === 'POST') {
      const { content } = JSON.parse(String(init?.body ?? '{}'))
      return json({ images: messageAttachments(String(content ?? '')).entries.flatMap(entry => {
        const url = attachments.get(entry.path)
        return url ? [{ label: entry.label ?? entry.name, url }] : []
      }) })
    }
    if (route === '/files/upload' && method === 'POST' && init?.body instanceof Blob) {
      const bytes = new Uint8Array(await init.body.arrayBuffer())
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      const name = new URL(path, 'https://preview.nubols.local').searchParams.get('name') ?? 'image.png'
      const file = `/workspace/attachments/${++attachmentId}-${name}`
      attachments.set(file, `data:${init.body.type || 'application/octet-stream'};base64,${btoa(binary)}`)
      return json({ path: file })
    }
    if (route === '/files/attachment' && method === 'DELETE') {
      attachments.delete(new URL(path, 'https://preview.nubols.local').searchParams.get('path') ?? '')
      return new Response(null, { status: 204 })
    }

    const titleMatch = route.match(/^\/chat\/([^/]+)\/title$/)
    if (titleMatch && method === 'PUT') {
      const title = String(JSON.parse(String(init?.body ?? '{}')).title ?? '').replace(/\s+/g, ' ').trim()
      if (!title) return json({ error: 'the title is empty' }, { status: 400 })
      const chat = chats.find(item => item.name === decodeURIComponent(titleMatch[1]))
      if (chat) chat.display_name = title
      return json({ ok: true, display_name: title })
    }
    if (route === '/sidebar/order') {
      if (method === 'PUT') sidebarOrder = JSON.parse(String(init?.body ?? '{}'))
      return json(sidebarOrder)
    }
    const cwdMatch = route.match(/^\/chat\/([^/]+)\/cwd$/)
    if (cwdMatch && method === 'PUT') {
      const name = decodeURIComponent(cwdMatch[1])
      const path = String(JSON.parse(String(init?.body ?? '{}')).path ?? '.')
      const cwd = path === '.' ? '/workspace' : path.startsWith('/') ? path : `/workspace/${path}`
      for (const chat of chats) if (chat.name === name || chat.parent_chat === name) chat.cwd = cwd
      return json({ ...sessionFor(name), cwd })
    }
    if (route === '/usage/limits') return json({ windows: planWindows, askable: [] })
    const readMatch = route.match(/^\/chat\/([^/]+)\/read$/)
    if (readMatch && method === 'PUT') {
      const chat = chats.find(item => item.name === decodeURIComponent(readMatch[1]))
      if (chat) chat.unread = false
      return json({ ok: true })
    }
    const pinMatch = route.match(/^\/chat\/([^/]+)\/pin$/)
    if (pinMatch && method === 'PUT') {
      const pinned = Boolean(JSON.parse(String(init?.body ?? '{}')).pinned)
      const chat = chats.find(item => item.name === decodeURIComponent(pinMatch[1]))
      if (chat) chat.pinned_at_ms = pinned ? Date.now() : 0
      return json({ ok: true, pinned_at_ms: chat?.pinned_at_ms ?? 0 })
    }

    if (route.startsWith('/chat/') && method !== 'GET') {
      const chat = decodeURIComponent(route.split('/')[2] ?? previewChat)
      return json(sessionFor(chat))
    }

    if (method === 'DELETE' || method === 'PUT' || method === 'POST') {
      return json({ ok: true })
    }

    return json({ error: `No preview fixture for ${method} ${route}` }, { status: 404 })
  }

  const stream = <T>(path: string, options: RuntimeStreamOptions<T>): RuntimeSubscription => {
    const route = normalizedPath(path)

    if (route.endsWith('/stream')) {
      return createSubscription(() => {
        if (options.completeStatuses?.includes(204)) options.onCompleteStatus?.(204)
        else options.onError(new Error('HTTP 204'))
      })
    }

    if (route.endsWith('/events')) {
      return createSubscription(() => {})
    }

    const input = JSON.parse(String(options.init?.body ?? '{}'))
    if (typeof input.replace_last_user === 'string') {
      return createSubscription(() => {
        const index = input.replace_last_user_index
        if (!Number.isInteger(index) || history[index]?.role !== 'user') {
          options.onError(new Error('The preview message is no longer editable.'))
          return
        }
        const user = { ...history[index], content: String(input.message), created_at_ms: Date.now() }
        const answer = 'Updated the mock message. You can reopen its image, edit the text, or replace the attachment.'
        history.splice(index, history.length - index, user, { role: 'assistant', content: answer })
        options.onEvent({ type: 'user_accepted', message_index: index, created_at_ms: user.created_at_ms, request_id: `preview-edit-${Date.now()}` } as T)
        options.onEvent({ type: 'text', content: answer } as T)
        options.onDone?.()
      })
    }

    if (typeof input.message === 'string' && input.message.startsWith('/')) {
      return createSubscription(() => {
        const event = previewCommandResult(input.message, commandState) as Extract<SSEEvent, { type: 'command_result' }>
        // Saved like the runtime saves it, so the reload after the reply keeps it.
        history.push(
          { role: 'user', content: input.message, command: event.command, command_input: true },
          { role: 'command', command: event.command, content: event.content, format: event.format, data: event.data, output: event.output },
        )
        options.onEvent(event as T)
        options.onDone?.()
      })
    }

    if (mode === 'activity' || mode === 'streaming') {
      const timers: ReturnType<typeof setTimeout>[] = []
      let at = 0
      for (const step of mode === 'streaming' ? streamingTurn() : replayTurn()) {
        if ('delay' in step) { at += step.delay; continue }
        if ('save' in step) { timers.push(setTimeout(() => history.push(...step.save), at)); continue }
        timers.push(setTimeout(() => options.onEvent(step as T), at))
      }
      timers.push(setTimeout(() => options.onDone?.(), at + 50))
      return { cancel: () => timers.forEach(clearTimeout) }
    }

    return createSubscription(() => {
      const answer = 'Preview mode uses the real workspace with deterministic runtime data.'
      if (typeof input.message === 'string') history.push({ role: 'user', content: input.message }, { role: 'assistant', content: answer })
      const events: SSEEvent[] = [{ type: 'text', content: answer }]
      events.forEach(event => options.onEvent(event as T))
      options.onDone?.()
    })
  }

  const reconnectingStream = <T>(
    path: string,
    options: RuntimeReconnectOptions<T>,
  ): RuntimeSubscription => {
    const route = normalizedPath(path)
    return createSubscription(() => {
      if (route === '/runs/events') {
        const snapshot: RunStatusEvent = {
          type: 'run_snapshot', runs: mode === 'approval' ? [approvalRun] : [],
        }
        options.onEvent(snapshot as T)
      }
    })
  }

  return { request, stream, reconnectingStream }
}

export function createMockRuntimePreview(mode: MockRuntimePreviewMode): MockRuntimePreview {
  return {
    transport: createMockRuntimeTransport(mode),
    workspaceProps: {
      initialView: mode === 'agents'
        ? 'agents'
        : mode === 'settings'
          ? 'agents'
          : mode === 'capabilities' ? 'connections' : 'sessions',
      initialChat: mode === 'session' || mode === 'events' || mode === 'approval' || mode === 'activity' || mode === 'streaming' ? previewChat : null,
      initialAgentBuilder: mode === 'settings',
      initialDeleteChat: mode === 'dialog' ? previewChat : null,
    },
  }
}

export const mockRuntimePreviewChat = previewChat
