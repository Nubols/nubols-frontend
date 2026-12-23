import { expect, test } from 'bun:test'
import { apiUsage, byUsage, usageCost, type UsageModelSummary } from '../src/dashboard/usage'
import { plainSnippet } from '../src/lib/promptOutline'

const model = (provider: string, name: string, totalTokens: number, estimatedCostMicrousd = 0, planCostMicrousd?: number): UsageModelSummary => ({
  provider, model: name, modelTurns: 1, inputTokens: 0, outputTokens: 0, cachedTokens: 0, reasoningTokens: 0,
  totalTokens, estimatedCostMicrousd, cacheSavingsMicrousd: 0, planCostMicrousd,
})
const models = [model('claude-agent', 'a', 10, 0, 900), model('openai', 'b', 30, 500), model('openai', 'c', 20, 0)]

test('models are listed by what is shown', () => {
  expect(byUsage(models, 'tokens').map(item => item.model)).toEqual(['b', 'c', 'a'])
  expect(byUsage(models, 'cost').map(item => item.model)).toEqual(['a', 'b', 'c'])
  expect(models.map(usageCost)).toEqual([900, 500, 0])
})

test('API usage leaves out providers used through a plan', () => {
  const plan = { provider: 'claude-agent', requests: 1, measuredRequests: 1, missingUsageRequests: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 10 }
  expect(apiUsage({ models, subscriptions: [plan] })).toEqual([{ provider: 'openai', model: 'b', requests: 2, totalTokens: 50, costMicrousd: 500 }])
})

test('search snippets lose their Markdown, cut links included', () => {
  expect(plainSnippet('**PRs:** [one](https://x.dev/1), `two` and [three](https://x.de')).toBe('PRs: one, two and three')
  expect(plainSnippet('one](https://x.dev/1) is **done**')).toBe('one is done')
  expect(plainSnippet('…agent/pull/120) and `run` for it')).toBe('…and run for it')
})
