import type { CommandOutputItem, SSEEvent } from '../lib/api'

// Slash commands for the preview, answered the way the agent's Runtime API
// answers them, so every command card can be seen without a runtime.

export const previewCommands = [
  { name: 'context', description: 'Show context window usage and settings' },
  { name: 'usage', description: 'Show daily usage: /usage [1d..3650d] [costs]' },
  { name: 'compact', description: 'Summarize part of the chat into session memory: /compact [guidance]' },
  { name: 'effort', description: 'Set reasoning effort: /effort <effort-level> (no args = list available)' },
  { name: 'security', description: 'Set security mode: /security default|sandbox|full' },
  { name: 'config', description: 'Configure global defaults' },
  { name: 'cwd', description: 'Show session files or set the project directory: /cwd [path]' },
  { name: 'commands', description: 'List user commands' },
  { name: 'agent', description: 'Set the session agent: /agent <name|default> (no args shows current agent)' },
  { name: 'safe', description: 'Add a pattern to the safe list: /safe <pattern>' },
  { name: 'unsafe', description: 'Add a pattern to the unsafe list: /unsafe <pattern>' },
  { name: 'agents', description: 'List available agents' },
  { name: 'fork', description: 'Fork through the latest assistant reply (TUI), or use a message Fork action' },
  { name: 'help', description: 'Show available commands' },
  { name: 'rules', description: 'Inspect active rules and their sources' },
]

const field = (label: string, ...values: string[]): CommandOutputItem => ({ kind: 'field', label, values })
const heading = (label: string): CommandOutputItem => ({ kind: 'heading', label, values: [] })
const text = (label: string): CommandOutputItem => ({ kind: 'text', label, values: [] })

const efforts = [
  { value: 'low', label: 'Low', description: 'Fastest replies with minimal thinking, for quick edits and simple questions' },
  { value: 'medium', label: 'Medium', description: 'Balanced speed and reasoning for most tasks' },
  { value: 'high', label: 'High', description: 'Deeper reasoning for complex refactors and debugging' },
  { value: 'xhigh', label: 'XHigh', description: 'Extended reasoning for hard, multi-file problems' },
  { value: 'max', label: 'Max', description: 'The largest reasoning budget, for the toughest investigations' },
]
const securityModes = [
  { value: 'default', label: 'Default', description: 'Agent permissions, unrestricted filesystem' },
  { value: 'sandbox', label: 'Sandbox', description: 'Agent permissions, writes limited to the workspace' },
  { value: 'full', label: 'Full access', description: 'No approvals, unrestricted filesystem' },
]

function usageDays(days: number) {
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(Date.now() - (days - 1 - index) * 86_400_000)
    const active = index % 5 !== 3
    const tokens = active ? 40_000 + ((index * 7919) % 90_000) : 0
    return {
      date: date.toISOString().slice(0, 10), requests: active ? 12 : 0, measured_requests: active ? 12 : 0,
      tokens, input: Math.round(tokens * 0.9), output: Math.round(tokens * 0.1), cached: Math.round(tokens * 0.5),
      estimated_api_cost: Math.round(tokens / 1_000_000 * 2.1 * 100) / 100, priced_requests: active ? 12 : 0,
      unknown_pricing_requests: 0, subscription_requests: 0, missing_usage_requests: 0,
    }
  })
}

/** The command_result event the agent would stream for this line. */
export function previewCommandResult(line: string, state: { effort: string; security: string }): SSEEvent {
  const [name = '', ...rest] = line.slice(1).trim().split(/\s+/)
  const args = rest.join(' ')
  const result = (output: CommandOutputItem[], data: Record<string, unknown> = {}, format: 'text' | 'help' | 'context' | 'usage' | 'config' = 'text', content = '') =>
    ({ type: 'command_result', command: name, format, content: content || output.map(item => item.label).join('\n'), data, output }) as SSEEvent
  switch (name) {
    case 'help':
      return result([], { commands: previewCommands }, 'help', 'Command catalog')
    case 'context':
      return result([], {
        used: 48_210, limit: 200_000, auto_compact_threshold: 160_000, unit: 'tokens', messages: 64, sent_messages: 52,
        tool_calls: 23, auto_summarize: true, compaction: { start: 0, end: 11 },
        cumulative_usage: { requests: 18, total_tokens: 412_000, prompt_tokens: 380_000, cached_tokens: 290_000, completion_tokens: 32_000 },
      }, 'context', 'Context snapshot')
    case 'usage': {
      const days = Number(/^(\d+)d$/.exec(rest[0] ?? '')?.[1] ?? 7)
      return result([], { days, costs: rest.includes('costs'), currency: 'USD', daily: usageDays(Math.min(Math.max(days, 1), 365)) }, 'usage', 'Usage snapshot')
    }
    case 'config':
      return result([], {
        model: 'anthropic/claude-opus-5-5', reasoning_effort: state.effort, security_mode: state.security, hide_thinking: false,
        subagents: true, auto_compact: true, hooks: true, conversation_screen: false, scroll_chat_on_turn_end: false,
        token_budget_enabled: false, token_budget_tokens: 1_000_000, auto_compact_tokens: 250_000,
      }, 'config', 'Configuration snapshot')
    case 'effort':
      if (!args) return result([field('Effort', state.effort)], { current: state.effort, usage: '/effort low|medium|high|xhigh|max|default', choices: efforts })
      if (!['none', 'minimal', 'default', ...efforts.map(effort => effort.value)].includes(args)) {
        return result([text(`Unknown effort: ${args}\nUsage: /effort none|minimal|low|medium|high|xhigh|max|default\n`)])
      }
      if (args !== 'default') state.effort = args
      return result(args === 'default' ? [] : [field('Effort', args)])
    case 'security':
      if (!args) return result([field('Security', state.security)], { current: state.security, usage: '/security default|sandbox|full', choices: securityModes })
      if (!securityModes.some(mode => mode.value === args)) return result([text(`Unknown security mode: ${args}\nUsage: /security default|sandbox|full\n`)])
      state.security = args
      return result([field('Security', args)])
    case 'cwd':
      return result(args ? [field('Directory', `/workspace/${args.replace(/^\/workspace\/?/, '')}`)] : [
        field('Directory', '/workspace/nubols-frontend'),
        field('Session', '/home/nubols/.nubols/chats/preview-design-system.json'),
        field('Settings', '/home/nubols/.nubols/chats/preview-design-system.session'),
      ])
    case 'commands':
      return result([heading('User commands:'), { kind: 'list', label: 'review', values: ['Review the current diff for bugs'] }, { kind: 'list', label: 'release-notes', values: ['Draft release notes from merged PRs'] }])
    case 'agent':
      return result([field('Agent', args || 'Default')])
    case 'agents':
      return result([
        field('Agent', 'Default'), field('Model', 'claude-opus-5-5', 'anthropic'), field('Effort', state.effort), field('Tools', '14'),
        text('\n'), heading('Available agents'), text('  Default (/agent default)\n'), text('  configurer\n'), text('  reviewer\n'),
      ])
    case 'rules':
      return result([
        heading('Active rules'),
        text('1. AGENTS.md\n'), field('Source', '/workspace/nubols-frontend/AGENTS.md'), field('Scope', 'project'),
        text('2. style\n'), field('Source', '/home/nubols/.nubols/rules/style.md'), field('Scope', 'user'),
      ], { rules: [
        { order: 1, name: 'AGENTS.md', kind: 'project', source: '/workspace/nubols-frontend/AGENTS.md', scope: 'project', overridden: [] },
        { order: 2, name: 'style', kind: 'rules', source: '/home/nubols/.nubols/rules/style.md', scope: 'user', overridden: [] },
      ] })
    case 'safe':
    case 'unsafe':
      return result([text(args ? `Added to ${name} list: ${args}\n` : `Usage: /${name} <pattern>\n`)])
    case 'fork':
      return result([text('Use Fork under a reply to continue from it in a new chat.\n')])
    case 'compact':
      return result([text('Context compacted; full history retained.\n')])
    default:
      return result([text(`Unknown command: /${name}  (try /help)\n`)])
  }
}
