import type { UsageRange, UsageSummary, UsageTotals } from '../dashboard/usage'
import type { AgentInfo, CapabilityCatalog, ChatSearchResult, ChatSession, Message, ModelInfo, PlanWindow, WorkspaceChange, WorkspaceFileEntry } from '#nubols/lib/api'

// Placeholder data for skeletons (components/ui/skeleton.tsx). A skeleton is
// the real view rendered with this data, so it only needs the shape and the
// typical lengths of real content: none of it is ever shown as text.

const words = (count: number) => Array.from({ length: count }, (_, index) => ['lorem', 'ipsum', 'dolor', 'amet', 'consectetur', 'adipiscing', 'elit', 'sed'][index % 8]).join(' ')

/** A conversation: two turns, one with tool calls. */
export const PLACEHOLDER_HISTORY: Message[] = [
  { role: 'user', content: words(12), history_start_index: 0, created_at_ms: 1 },
  { role: 'assistant', content: `${words(40)}\n\n${words(28)}`, history_start_index: 1, created_at_ms: 2, completed_at_ms: 3 },
  { role: 'user', content: words(7), history_start_index: 2, created_at_ms: 4 },
  {
    role: 'assistant', content: words(34), history_start_index: 3, created_at_ms: 5, completed_at_ms: 6,
    tool_calls: [
      { name: 'read_file', args: { path: 'src/components/layout/Sidebar.tsx' }, result: { content: '' } },
      { name: 'bash', args: { command: 'bun test tests/sidebar.test.ts' }, result: { content: '' } },
    ],
  },
]

/** Sessions in two projects. */
export const PLACEHOLDER_CHATS: ChatSession[] = [
  // Short enough not to truncate: a bar keeps the row's margin on both sides.
  ['Refine loading states', 'web-application'], ['Fix sidebar on phones', 'web-application'], ['Review the release', 'web-application'],
  ['Document the API', 'documentation'], ['Summarize issues', 'documentation'],
].map(([title, project], index) => ({ name: `placeholder-${index}`, display_name: title, cwd: `/workspace/${project}`, workspace_root: '/workspace' }))

/** Agents with a description each. */
export const PLACEHOLDER_AGENTS: AgentInfo[] = [words(3), words(2), words(4)].map((name, index) => ({
  name: `${name} ${index}`, description: words(14 + index * 3), model: 'placeholder-model',
}))

const files = (count: number) => Array.from({ length: count }, (_, index) => ({ name: `${words(2)} ${index}`, description: words(12 + index * 2), content: '', scope: 'workspace' }))

/** A few entries of each kind of capability. */
export const PLACEHOLDER_CAPABILITIES: CapabilityCatalog = {
  mcps: [0, 1, 2].map(index => ({ name: `${words(2)} ${index}`, description: words(12), transport: 'http', url: 'https://example.invalid/mcp', excluded_by_default: false, loaded: true, tools: 8 })),
  skills: files(3), commands: files(3), rules: files(2),
  hooks: [0, 1].map(index => ({ name: `${words(2)} ${index}`, event: 'cron', every: '1h', prompt: words(12) })),
  tools: [],
}

/** Search results: titles, a snippet each, a date and a project. */
export const placeholderSearchResults = (count: number): ChatSearchResult[] => PLACEHOLDER_CHATS.concat(PLACEHOLDER_CHATS, PLACEHOLDER_CHATS).slice(0, count)
  .map((chat, index) => ({ ...chat, name: `placeholder-${index}`, project: 'workspace', snippet: words(16), updated_at_ms: Date.UTC(2026, 0, 12) }))

/** Lines of code of varied lengths and indents. */
export const PLACEHOLDER_CODE = Array.from({ length: 28 }, (_, index) =>
  index % 7 === 6 ? '' : `${'  '.repeat([0, 1, 1, 2, 1, 0][index % 6])}${words(3 + (index * 5) % 9)}`).join('\n')

/** Changed files of one turn. */
export const PLACEHOLDER_CHANGES: WorkspaceChange[] = ['src/components/layout/Sidebar.tsx', 'src/lib/placeholders.ts', 'tests/sidebar.test.ts']
  .map((path, index) => ({ id: `placeholder-${index}`, path, operation: 'modify', status: 'applied' }))

/** A workspace's top level: folders, then files. */
export const PLACEHOLDER_FILES: WorkspaceFileEntry[] = [
  ['src', 'directory'], ['tests', 'directory'], ['docs', 'directory'], ['README.md', 'file'], ['package.json', 'file'], ['tsconfig.json', 'file'],
].map(([name, type]) => ({ name, path: name, type: type as WorkspaceFileEntry['type'], size: 0 }))

/** A plan's five-hour and weekly windows. */
export const PLACEHOLDER_PLAN_WINDOWS: PlanWindow[] = [
  { provider: 'placeholder', id: 'five_hour', windowMinutes: 300, usedPercent: 40, resetsAt: 1_800_000_000 },
  { provider: 'placeholder', id: 'seven_day', windowMinutes: 10_080, usedPercent: 20, resetsAt: 1_800_000_000 },
]

/** A model with a name of typical length. */
export const PLACEHOLDER_MODEL: ModelInfo = { slug: 'placeholder/model', display_name: 'Model name 5', reasoning_efforts: ['medium'] }

const usageTotals = (scale: number): UsageTotals => ({
  modelTurns: 40 * scale, inputTokens: 900_000 * scale, outputTokens: 60_000 * scale, cachedTokens: 600_000 * scale, reasoningTokens: 20_000 * scale,
  totalTokens: 960_000 * scale, estimatedCostMicrousd: 4_200_000 * scale, cacheSavingsMicrousd: 900_000 * scale,
})

/** A usage range with a few sessions and models and an uneven timeline. */
export function placeholderUsage(rangeDays: UsageRange): UsageSummary {
  const day = (index: number) => new Date(Date.UTC(2026, 0, 1) + index * 86_400_000).toISOString().slice(0, 10)
  const models = ['model-a', 'model-b', 'model-c']
  return {
    rangeDays, scope: 'local', timezone: 'UTC', currency: 'USD', totals: usageTotals(10),
    sessions: PLACEHOLDER_CHATS.map((chat, index) => ({ ...usageTotals(5 - index), sessionId: chat.name, displayName: chat.display_name ?? '', lastOccurredAt: 0 })),
    models: models.map((model, index) => ({ ...usageTotals(3 - index), provider: 'placeholder', model })),
    timeline: Array.from({ length: rangeDays }, (_, index) => ({ ...usageTotals(1 + (index * 7) % 5), date: day(index) })),
    modelTimeline: [],
  }
}
