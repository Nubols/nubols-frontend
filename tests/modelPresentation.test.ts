import { describe, expect, test } from 'bun:test'
import { modelTone, tidyModelName } from '../src/dashboard/modelPresentation'

describe('tidyModelName', () => {
  test('turns model IDs into readable names', () => {
    expect(tidyModelName('claude-opus-5-5')).toBe('Claude Opus 5.5')
    expect(tidyModelName('gpt-5.2-codex')).toBe('GPT-5.2 Codex')
    expect(tidyModelName('gpt-5.1-codex-mini')).toBe('GPT-5.1 Codex Mini')
    expect(tidyModelName('opencode-go/kimi-k2.6')).toBe('Kimi K2.6')
    expect(tidyModelName('claude-sonnet-4-5-20250929')).toBe('Claude Sonnet 4.5')
    expect(tidyModelName('gemini-2.5-pro')).toBe('Gemini 2.5 Pro')
    expect(tidyModelName('o4-mini')).toBe('o4-mini')
    expect(tidyModelName('')).toBe('Model not recorded')
    expect(tidyModelName('unknown')).toBe('Model not recorded')
  })
})

describe('modelTone', () => {
  test('keeps the first tone and varies the rest', () => {
    const base = 'rgb(217 119 87)'
    const tones = [0, 1, 2, 3].map(index => modelTone(base, index))
    expect(new Set(tones).size).toBe(4)
    expect(tones[0]).toBe("hsl(14.8 63.1% 59.6%)")
  })
  test('greys stay grey', () => {
    expect(modelTone('rgb(168 168 168)', 1)).toMatch(/ 0\.0% /)
  })
})
