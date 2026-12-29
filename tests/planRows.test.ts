import { expect, test } from 'bun:test'
import { apiUsage, currentWindow, missingLimitsNote, planRows, sharedPlanRows, usedPercentLabel } from '../src/dashboard/usage'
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

test('a plan without limits says why', () => {
  const [row] = planRows({ subscriptions: [usage] })
  expect(missingLimitsNote(row, null)).toBe('Checking limits…')
  expect(missingLimitsNote(row, { windows: [] })).toContain('too old')
  expect(missingLimitsNote(row, { windows: [], askable: [] })).toBe('See your limits under Manage usage.')
  expect(missingLimitsNote(row, { windows: [], askable: ['codex'] })).toContain('Run codex once')
  const [agy] = planRows({ subscriptions: [{ ...usage, provider: 'antigravity' }] })
  expect(missingLimitsNote(agy, { windows: [], askable: [] })).toContain('Not signed in')
  expect(missingLimitsNote(agy, { windows: [], askable: ['antigravity'] })).toBe('It reported no limits.')
})

test('Antigravity is never listed as API use', () => {
  const totals = { modelTurns: 14, inputTokens: 0, outputTokens: 0, cachedTokens: 0, reasoningTokens: 0, totalTokens: 0, estimatedCostMicrousd: 0, cacheSavingsMicrousd: 0 }
  expect(apiUsage({ models: [{ ...totals, provider: 'antigravity', model: 'gemini' }] })).toEqual([])
})

test('a barely started window is not shown as unused', () => {
  expect([0, 0.3, 50.4, 99.6, 100].map(usedPercentLabel)).toEqual(['0%', '<1%', '50%', '99%', '100%'])
})

test('an unused window has not started, and one past its reset is unused', () => {
  const window = { provider: 'codex', id: 'five_hour', windowMinutes: 300, reportedAt: 1000, resetsAt: 1000 + 18_003 }
  expect(currentWindow({ ...window, usedPercent: 0 }, 2_000_000)).toEqual({ usedPercent: 0, started: false })
  expect(currentWindow({ ...window, usedPercent: 0, resetsAt: 9000 }, 2_000_000)).toEqual({ usedPercent: 0, started: true })
  expect(currentWindow({ ...window, usedPercent: 40 }, 2_000_000)).toEqual({ usedPercent: 40, started: true })
  expect(currentWindow({ ...window, usedPercent: 40 }, 20_000_000)).toEqual({ usedPercent: 0, started: false })
})

test('the plans of several machines: use added up, limits averaged over those that report them', () => {
  const now = 1_000_000_000
  const at = now / 1000
  const window = (usedPercent: number, resetsAt: number, id = 'five_hour', provider = 'claude-agent') => ({ provider, id, usedPercent, resetsAt, windowMinutes: 300 })
  const pc = planRows({ subscriptions: [{ ...usage, provider: 'claude-agent', requests: 5, totalTokens: 10 }], planWindows: [window(20, at + 900), window(70, at + 90_000, 'seven_day')] })
  const cloud = planRows({ subscriptions: [{ ...usage, provider: 'claude-agent', requests: 2, totalTokens: 1 }, usage], planWindows: [window(61, at + 7200)] })
  const [claude, chatgpt] = sharedPlanRows([pc, cloud], now)
  expect([claude.name, claude.usage?.requests, claude.usage?.totalTokens]).toEqual(['Claude', 7, 11])
  const [five, week] = claude.groups[0].windows
  expect(five).toMatchObject({ usedPercent: 40.5, averageOf: 2, resetsAt: at + 900, resetsVary: true })
  expect(currentWindow(five, now)).toEqual({ usedPercent: 40.5, started: true })
  expect(week).toMatchObject({ usedPercent: 70 })
  expect(week.averageOf).toBeUndefined()
  expect(chatgpt).toMatchObject({ name: 'ChatGPT', groups: [] })
  // One that has reset counts as unused; the same account resets once.
  expect(sharedPlanRows([[pc[0]], planRows({ planWindows: [window(90, at - 5)] })], now)[0].groups[0].windows[0]).toMatchObject({ usedPercent: 10, resetsVary: false })
  const idle = sharedPlanRows([planRows({ planWindows: [window(90, at - 5)] }), planRows({ planWindows: [window(80, at - 9)] })], now)[0].groups[0].windows[0]
  expect(currentWindow(idle, now)).toEqual({ usedPercent: 0, started: false })
})
