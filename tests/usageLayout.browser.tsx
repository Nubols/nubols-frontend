// Serve with `bun run dev`, then open /tests/usageLayout.browser.html on a wide window.
// Usage: both titles and the Cost/Tokens switch share one line; the dates start where the chart does.
import { createRoot } from 'react-dom/client'
import { UsageDashboard } from '../src/dashboard/UsageDashboard'
import type { UsageDataSource, UsageSnapshot } from '../src/dashboard/usage'
import '../src/index.css'

const totals = (tokens: number) => ({ inputTokens: tokens, outputTokens: tokens / 50, cachedTokens: tokens * 0.9, reasoningTokens: 0, totalTokens: tokens, modelTurns: 40, estimatedCostMicrousd: tokens / 10, planCostMicrousd: 0, cacheSavingsMicrousd: 0 })
const days = Array.from({ length: 30 }, (_, index) => new Date(Date.UTC(2026, 10, 30 + index)).toISOString().slice(0, 10))
const models = [{ provider: 'openai-chatgpt', model: 'gpt-6.3-astra' }, { provider: 'claude-agent', model: 'claude-opus-5-5' }, { provider: 'claude-agent', model: 'claude-opus-5-6' }]
const amount = (day: number, model: number) => Math.round(8e7 * Math.max(0, Math.sin(day / (3 + model)) + model * 0.3))
const snapshot = { personal: {
  rangeDays: 30, scope: 'local', timezone: 'UTC', currency: 'USD', totals: totals(1.2e9),
  sessions: Array.from({ length: 52 }, (_, index) => ({ sessionId: `s${index}`, displayName: `Session ${index}`, lastOccurredAt: Date.now(), ...totals(1e6) })),
  models: models.map((model, index) => ({ ...model, ...totals(4e8 - index * 3e7) })),
  timeline: days.map((date, day) => ({ date, ...totals(models.reduce((sum, _, index) => sum + amount(day, index), 0)) })),
  modelTimeline: days.flatMap((date, day) => models.map((model, index) => ({ date, ...model, ...totals(amount(day, index)) }))),
  completeness: { measuredRequests: 9000, missingUsageRequests: 307, subscriptionRequests: 7394, unknownPricingRequests: 97 },
} } as unknown as UsageSnapshot
const source: UsageDataSource = { cacheKey: 'test', load: async () => snapshot }
createRoot(document.getElementById('root')!).render(<div className="h-[900px] w-full overflow-auto bg-[var(--color-surface-page)]"><UsageDashboard dataSource={source} /></div>)

const assert = (value: unknown, label: string) => { if (!value) throw new Error(label) }
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const middle = (element: Element) => { const range = document.createRange(); range.selectNodeContents(element); const box = range.getBoundingClientRect(); return (box.top + box.bottom) / 2 }
async function run() {
  await pause(1200)
  const title = (name: string) => [...document.querySelectorAll('h2')].find(item => item.textContent === name)!
  const left = title('Processed tokens'), right = title('Daily tokens'), change = document.querySelector('[aria-label="Usage metric"]')!
  const at = [middle(left), middle(right), change.getBoundingClientRect().top + change.getBoundingClientRect().height / 2]
  assert(Math.max(...at) - Math.min(...at) < 1, `one line: ${at.join(', ')}`)
  const font = (item: Element) => { const style = getComputedStyle(item); return [style.font, style.color, style.letterSpacing, style.textTransform].join() }
  assert(font(left) === font(right), 'the same type')
  const chart = document.querySelector('svg[aria-label="Daily processed tokens"]')!, lines = [...chart.querySelectorAll('line')].map(item => item.getBoundingClientRect())
  const dates = chart.parentElement!.nextElementSibling!.children
  const start = document.createRange(); start.selectNodeContents(dates[0])
  assert(Math.abs(start.getBoundingClientRect().left - lines[0].left) < 1.5, `dates start with the lines: ${start.getBoundingClientRect().left} and ${lines[0].left}`)
  const labels = [...chart.previousElementSibling!.querySelectorAll('.inline-block')].map(middle)
  assert(labels.every((value, index) => Math.abs(value - lines[index].top) < 2), `numbers beside their lines: ${labels} and ${lines.map(item => item.top)}`)
  assert(chart.getBoundingClientRect().height > 310, `a taller chart: ${chart.getBoundingClientRect().height}`)
  document.getElementById('results')!.textContent = 'PASS: titles, switch, dates and numbers line up'
}
void run().catch(error => { document.getElementById('results')!.textContent = `FAIL: ${error.message}` })
