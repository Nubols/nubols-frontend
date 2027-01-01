import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { MessageBubble } from '../../src/components/chat/MessageBubble'
import { applyUtilityEvent, type ChatMessage } from '../../src/hooks/useChat'
import { niceMax, usageBuckets } from '../../src/lib/usageBuckets'

test('command results are distinct from assistant prose and render structured context', () => {
  const markup = renderToStaticMarkup(<MessageBubble message={{
    id: 'context', role: 'command', command: 'context', blocks: [],
    commandResult: { format: 'context', content: 'raw terminal text',
      data: { used: 12000, limit: 500000, auto_compact_threshold: 225000, unit: 'tokens', messages: 42, sent_messages: 31,
        tool_calls: 7, model: 'test-model', effort: 'high', auto_summarize: true,
        compaction: { start: 0, end: 11 },
        cumulative_usage: { requests: 3, total_tokens: 20000, prompt_tokens: 14000,
          cached_tokens: 5000, completion_tokens: 6000 } } },
  }} />)
  expect(markup).toContain('>Context</span>')
  expect(markup).toContain('12K')
  expect(markup).toContain('of 500K tokens')
  expect(markup.indexOf('of 500K tokens')).toBeLessThan(markup.indexOf('aria-label="Context usage"'))
  expect(markup).toContain('min-h-(--control-height-md) items-center justify-between gap-3 px-3 py-1')
  expect(markup).toContain('text-ui-xs leading-6 font-mono text-white/40')
  expect(markup).toContain('aria-label="Context usage"')
  expect(markup).toContain('aria-valuetext="12,000 of 500,000 tokens; auto-compact at 225,000 tokens"')
  expect(markup).toContain('225,000 tokens')
  expect(markup).toContain('left:45%')
  expect(markup).toContain('bg-[var(--color-meter-fill)]')
  expect(markup).toContain('w-full overflow-hidden rounded-xl bg-[var(--color-surface-panel)]')
  expect(markup).not.toContain('max-w-2xl')
  expect(markup).not.toContain('uppercase')
  expect(markup).toContain('>42<')
  expect(markup).toContain('31 in memory')
  expect(markup).toContain('messages 0–11 compacted')
  expect(markup).toContain('>Requests<')
  expect(markup).toContain('20K tokens')
  expect(markup).toContain('>36%<')
  expect(markup).toContain('5K of 14K · 6K out')
  expect(markup).not.toContain('test-model')
  expect(markup).not.toContain('high effort')
  expect(markup).not.toContain('raw terminal text')
  expect(markup).not.toContain('Copy message')
  expect(markup).not.toContain('Good response')
})

test('help lists one command per row under the shared header without an outer border', () => {
  const markup = renderToStaticMarkup(<MessageBubble message={{
    id: 'help', role: 'command', command: 'help', blocks: [],
    commandResult: { format: 'help', content: 'Command catalog', data: { commands: [
      { name: 'help', description: 'Show available commands' },
      { name: 'context', description: 'Show context usage' },
    ] } },
  }} />)
  expect(markup).toContain('w-full overflow-hidden rounded-xl bg-[var(--color-surface-panel)]')
  expect(markup).not.toContain('border border-')
  expect(markup).toContain('>Commands</span>')
  expect(markup).toContain('grid-cols-[max-content_minmax(0,1fr)]')
  expect(markup).not.toContain('truncate')
  expect(markup).not.toContain('min-h-10')
  expect(markup).not.toContain('sm:grid-cols-2')
  expect(markup).toContain('/help')
  expect(markup).toContain('/context')
})

test('text command results use a readable heading and balanced body padding', () => {
  const markup = renderToStaticMarkup(<MessageBubble message={{
    id: 'security', role: 'command', command: 'security', blocks: [],
    commandResult: { format: 'text', content: 'Security mode: sandbox', data: {} },
  }} />)
  expect(markup).toContain('>Security mode</span>')
  expect(markup).not.toContain('>/security</span>')
  expect(markup).toContain('px-3 pb-3')
  expect(markup).not.toContain('border border-')
})

test('custom command headings fall back to a readable name', () => {
  const markup = renderToStaticMarkup(<MessageBubble message={{
    id: 'custom', role: 'command', command: 'sync-data', blocks: [],
    commandResult: { format: 'text', content: 'Done', data: {} },
  }} />)
  expect(markup).toContain('>Sync data</span>')
})

test('compaction divider shows progress and completion separately', () => {
  const pending = renderToStaticMarkup(<MessageBubble message={{
    id: 'compact', role: 'event', event: 'compaction', streaming: true,
    blocks: [{ type: 'compaction', content: 'Compacting context...' }],
  }} />)
  const complete = renderToStaticMarkup(<MessageBubble message={{
    id: 'compact', role: 'event', event: 'compaction',
    blocks: [{ type: 'compaction', content: 'Context compacted' }],
  }} />)
  expect(pending.replace(/<[^>]+>/g, '')).toContain('Compacting context...')
  expect(pending).toContain('tool-activity-running')
  expect(complete).toContain('Context compacted')
  expect(complete).not.toContain('tool-activity-running')
  // The compaction icon appears once it has compacted, not while it works.
  expect(pending).not.toContain('lucide-minimize2')
  expect(complete).toContain('lucide-minimize2')
})

test('compaction between two steps of a reply splits it around the divider', () => {
  const messages: ChatMessage[] = [{ id: 'assistant', role: 'assistant', streaming: true,
    blocks: [{ type: 'text', content: 'Reading the files first.' }] }]
  const pending = applyUtilityEvent(messages, 'assistant', { type: 'compaction_start' })!
  expect(pending.map(message => message.role)).toEqual(['assistant', 'event', 'assistant'])
  expect(pending[0].blocks).toEqual(messages[0].blocks)
  expect(pending[0].streaming).toBe(false)
  expect(pending[2].id).toBe('assistant')
  expect(pending[2].blocks).toEqual([])
  const complete = applyUtilityEvent(pending, 'assistant', { type: 'compaction', content: 'Context compacted' })!
  expect(complete[1].streaming).toBe(false)
  expect(complete[2].id).toBe('assistant')
})

test('command and compaction stream events update one utility result', () => {
  const messages: ChatMessage[] = [{ id: 'assistant', role: 'assistant', blocks: [], streaming: true }]
  const pending = applyUtilityEvent(messages, 'assistant', { type: 'compaction_start' })!
  expect(pending).toHaveLength(2)
  expect(pending[0].streaming).toBe(true)
  const complete = applyUtilityEvent(pending, 'assistant', { type: 'compaction', content: 'Context compacted' })!
  expect(complete).toHaveLength(2)
  expect(complete[0].streaming).toBe(false)
  expect(complete[0].blocks[0]).toEqual({ type: 'compaction', content: 'Context compacted' })
  const command = applyUtilityEvent(messages, 'assistant', { type: 'command_result', command: 'context',
    format: 'context', content: 'Context snapshot', data: { limit: 100000 } })!
  expect(command[0].role).toBe('command')
  expect(command[0].commandResult?.data.limit).toBe(100000)
})

test('usage snapshots render measured tokens and honest unknown/subscription costs', () => {
  // The label leaves out the year only while it is the current one.
  const daily = [{ date: `${new Date().getFullYear()}-10-08`, requests: 3, tokens: 600, input: 500, output: 100, cached: 200,
    priced_requests: 0, unknown_pricing_requests: 1, subscription_requests: 2,
    missing_usage_requests: 1, estimated_api_cost: 0 }]
  const markup = renderToStaticMarkup(<MessageBubble message={{
    id: 'usage', role: 'command', command: 'usage', blocks: [],
    commandResult: { format: 'usage', content: 'Usage snapshot', data: { days: 7, currency: 'USD', costs: false, daily } },
  }} />)
  expect(markup).toContain('Last 7 days · all sessions')
  expect(markup).toContain('500 in · 100 out')
  expect(markup).toContain('2 on a subscription')
  expect(markup).toContain('aria-label="Oct 8: 600"')
  // No priced requests: the cost is unknown, never a misleading $0.00.
  expect(markup).toContain('>Unknown<')
  expect(markup).toContain('No priced requests in this period')
  expect(markup).toContain('* 1 requests did not report token usage')
  expect(markup).toContain('Subscription requests are covered by plan quotas, not API cost')
  expect(markup).not.toContain('>$0.00<')
})

test('plan usage is shown at API list prices, labelled as an estimate', () => {
  const daily = [{ date: '2026-10-08', requests: 3, tokens: 600, input: 500, output: 100, cached: 200,
    priced_requests: 1, estimated_api_cost: 0.5, subscription_requests: 2, plan_priced_requests: 2, plan_api_cost: 1.25 }]
  const markup = renderToStaticMarkup(<MessageBubble message={{
    id: 'usage-plan', role: 'command', command: 'usage', blocks: [],
    commandResult: { format: 'usage', content: 'Usage snapshot', data: { days: 7, currency: 'USD', costs: false, daily } },
  }} />)
  expect(markup).toContain('>$1.75<')
  expect(markup).toContain('$0.50 API · $1.25 covered by plan')
  expect(markup).toContain('their cost is estimated at API list prices')
  expect(markup).not.toContain('No priced requests in this period')
  expect(usageBuckets(daily)[0]).toMatchObject({ planCost: 1.25, planPriced: 2 })
})

test('usage only on a plan reads as API value covered by the plan', () => {
  const daily = [{ date: '2026-10-08', requests: 2, tokens: 600, input: 500, output: 100, cached: 200,
    subscription_requests: 2, plan_priced_requests: 2, plan_api_cost: 1.25 }]
  const markup = renderToStaticMarkup(<MessageBubble message={{
    id: 'usage-plan-only', role: 'command', command: 'usage', blocks: [],
    commandResult: { format: 'usage', content: 'Usage snapshot', data: { days: 7, currency: 'USD', costs: false, daily } },
  }} />)
  expect(markup).toContain('>API value<')
  expect(markup).toContain('>$1.25<')
  expect(markup).toContain('Covered by your plan')
})

test('usage buckets fold long ranges into weeks and months with a readable scale', () => {
  const day = (date: string, tokens: number) => ({ date, tokens, requests: 1 })
  const span = (days: number) => Array.from({ length: days }, (_, index) => {
    const date = new Date(Date.UTC(2026, 0, 1 + index))
    return day(date.toISOString().slice(0, 10), 10)
  })
  expect(usageBuckets(span(30))).toHaveLength(30)
  const weeks = usageBuckets(span(90))
  expect(weeks.length).toBeGreaterThanOrEqual(13)
  expect(weeks.length).toBeLessThanOrEqual(14)
  expect(weeks.reduce((total, bucket) => total + bucket.tokens, 0)).toBe(900)
  const months = usageBuckets(span(300))
  expect(months.length).toBeLessThanOrEqual(11)
  expect(months.reduce((total, bucket) => total + bucket.requests, 0)).toBe(300)
  expect(niceMax(0)).toBeGreaterThan(0)
  expect(niceMax(600)).toBe(1000)
  expect(niceMax(6_877_091)).toBeGreaterThanOrEqual(6_877_091)
})

test('configuration command snapshots retain effective booleans and limits', () => {
  const markup = renderToStaticMarkup(<MessageBubble message={{
    id: 'config', role: 'command', command: 'config', blocks: [],
    commandResult: { format: 'config', content: 'Configuration snapshot', data: {
      auto_compact: true, auto_compact_tokens: 250000, hooks: true,
      token_budget_enabled: false, token_budget_tokens: 1000000,
      conversation_screen: false, scroll_chat_on_turn_end: false,
    } },
  }} />)
  expect(markup).toContain('At 250K tokens')
  expect(markup).not.toContain('1M')
  expect(markup).toContain('Token budget')
  expect(markup).toContain('No limit per run')
  expect(markup).toContain('>Off<')
})

test('help leaves out commands the app has buttons for', () => {
  const markup = renderToStaticMarkup(<MessageBubble message={{
    id: 'help-fork', role: 'command', command: 'help', blocks: [],
    commandResult: { format: 'help', content: 'Command catalog', data: { commands: [
      { name: 'fork', description: 'Fork through the latest reply' },
      { name: 'release-notes', description: 'Draft release notes' },
    ] } },
  }} />)
  expect(markup).not.toContain('/fork')
  expect(markup).toContain('/release-notes')
})
