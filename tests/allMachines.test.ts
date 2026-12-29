import { expect, test } from 'bun:test'
import { allMachinesDataSource } from '../src/dashboard/allMachines'
import { UsageRefused } from '../src/dashboard/runtimeUsage'
import type { UsageDataSource, UsageSummary } from '../src/dashboard/usage'
import type { ChatSearchPage, ChatSearchResult } from '../src/lib/api'
import { askMachines, firstResults, listNames, mergeResults } from '../src/lib/askMachines'

const chat = (name: string, at: number) => ({ name, updated_at_ms: at } as ChatSearchResult)
const totals = (tokens: number) => ({ modelTurns: 1, inputTokens: tokens, outputTokens: 0, cachedTokens: 0, reasoningTokens: 0, totalTokens: tokens, estimatedCostMicrousd: tokens, cacheSavingsMicrousd: 0 })
const usage = (tokens: number, date: string, timezone = 'UTC'): UsageSummary => ({
  rangeDays: 7, scope: 'local', timezone, currency: 'USD', totals: totals(tokens),
  sessions: [{ sessionId: 'chat', displayName: 'Same name', lastOccurredAt: tokens, ...totals(tokens) }],
  models: [{ provider: 'openai', model: 'a', ...totals(tokens) }],
  timeline: [{ date, ...totals(tokens) }], modelTimeline: [{ date, provider: 'openai', model: 'a', ...totals(tokens) }],
  planWindows: [{ provider: 'codex', id: 'x', resetsAt: 1, usedPercent: 40 }],
} as UsageSummary)
const source = (key: string, load: () => Promise<UsageSummary>): UsageDataSource => ({ cacheKey: key, load: async () => ({ personal: await load() }) })

test('results of several machines are one list, each in its own order', () => {
  const merged = mergeResults([
    { machine: 'pc', chats: [chat('title-match', 10), chat('a', 50)] },
    { machine: 'cloud', chats: [chat('b', 40), chat('c', 30)] },
  ])
  expect(merged.map(item => `${item.machine}/${item.name}`)).toEqual(['cloud/b', 'cloud/c', 'pc/title-match', 'pc/a'])
})

test('a later page asks for as many results as it needs', async () => {
  const asked: string[] = []
  const all = Array.from({ length: 230 }, (_, index) => chat(String(index), index))
  const page = await firstResults(async (limit, offset): Promise<ChatSearchPage> => {
    asked.push(`${limit}@${offset}`)
    return { chats: all.slice(offset, offset + limit), total: all.length, total_chats: all.length, limit, offset }
  }, 210)
  expect(asked).toEqual(['100@0', '100@100', '10@200'])
  expect(page.chats.length).toBe(210)
})

test('a machine that never answers does not hold up the others', async () => {
  const [on, off] = await askMachines(['on', 'off'], name => name === 'on' ? Promise.resolve(1) : new Promise<number>(() => {}), undefined, 20)
  expect(on.value).toBe(1)
  expect(off.error).toBe('It did not answer.')
})

test('usage is added up by day and model, and says who is missing', async () => {
  let askedOff = false
  const { personal, machines } = await allMachinesDataSource([
    { id: 'pc', label: 'Home PC', offline: false, source: source('pc', async () => usage(100, '2026-12-28', 'Europe/Madrid')) },
    { id: 'cloud', label: 'Nubols Cloud', offline: false, source: source('cloud', async () => usage(30, '2026-12-28')) },
    { id: 'old', label: 'Old', offline: false, source: source('old', async () => { throw new UsageRefused('Not allowed.') }) },
    { id: 'off', label: 'Laptop', offline: true, source: source('off', async () => { askedOff = true; return usage(1, 'x') }) },
  ]).load(7)
  expect(personal.totals.totalTokens).toBe(130)
  expect(personal.models.map(model => model.totalTokens)).toEqual([130])
  expect(personal.timeline.map(day => [day.date, day.totalTokens])).toEqual([['2026-12-28', 130]])
  expect(personal.sessions.map(session => [session.sessionId, session.machine])).toEqual([['pc/chat', 'Home PC'], ['cloud/chat', 'Nubols Cloud']])
  // One account's limits are never added to another's.
  expect(personal.planWindows).toBeUndefined()
  expect(personal.timezone).toBe('each machine’s time zone')
  expect(machines?.map(machine => [machine.label, Boolean(machine.usage), machine.error])).toEqual([
    ['Home PC', true, undefined], ['Nubols Cloud', true, undefined], ['Old', false, 'Not allowed.'], ['Laptop', false, undefined]])
  expect(askedOff).toBe(false)
})

test('names read as a sentence', () => {
  expect([listNames(['A']), listNames(['A', 'B']), listNames(['A', 'B', 'C'])]).toEqual(['A', 'A and B', 'A, B and C'])
})
