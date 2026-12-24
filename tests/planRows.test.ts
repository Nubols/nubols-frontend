import { expect, test } from 'bun:test'
import { planRows } from '../src/dashboard/usage'
import { planWindowLabel } from '../src/components/workspace/planUsage'

const usage = { provider: 'openai-chatgpt', requests: 3, measuredRequests: 3, missingUsageRequests: 0, inputTokens: 1, outputTokens: 1, cachedTokens: 0, totalTokens: 2 }

test('a plan is one row, whichever name its usage and its limits carry', () => {
  const rows = planRows({ subscriptions: [{ ...usage, provider: 'antigravity' }, usage], planWindows: [
    { provider: 'codex', id: 'seven_day', windowMinutes: 10080, resetsAt: 2 },
    { provider: 'codex', id: 'five_hour', windowMinutes: 300, resetsAt: 1 },
  ] })
  expect(rows.map(row => row.name)).toEqual(['ChatGPT', 'Google Antigravity'])
  expect(rows[0].usage).toBe(usage)
  expect(rows[0].groups[0].windows.map(window => window.id)).toEqual(['five_hour', 'seven_day'])
})

test('limits asked for just now replace those of the summary, and keep their groups', () => {
  const rows = planRows({ planWindows: [{ provider: 'antigravity', id: 'five_hour', resetsAt: 1 }] }, [
    { provider: 'antigravity', id: 'Gemini:seven_day', group: 'Gemini', windowMinutes: 10080, resetsAt: 1 },
    { provider: 'antigravity', id: 'Claude:five_hour', group: 'Claude', windowMinutes: 300, resetsAt: 1 },
  ])
  expect(rows[0].groups.map(group => group.name)).toEqual(['Gemini', 'Claude'])
  expect(rows[0].groups.map(group => planWindowLabel(group.windows[0]))).toEqual(['Weekly window', '5-hour window'])
})

test('older runtimes report only Claude windows', () => {
  expect(planRows({ claudeUsageWindows: [{ id: 'five_hour', resetsAt: 1 }] }).map(row => row.name)).toEqual(['Claude'])
  expect(planRows({})).toEqual([])
})
