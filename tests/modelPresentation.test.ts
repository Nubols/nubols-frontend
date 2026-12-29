import { describe, expect, test } from 'bun:test'
import { modelTone } from '../src/dashboard/modelPresentation'
import { filterModels, modelName, tidyModelName } from '../src/components/ui/runtime-metadata-utils'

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

describe('modelName', () => {
  test('cleans IDs and OpenAI’s dashed names', () => {
    expect(modelName('claude-haiku-5-5')).toBe('Claude Haiku 5.5')
    expect(modelName('GPT-6.3-Astra')).toBe('GPT-6.3 Astra')
    expect(modelName('codex/gpt-6.2-sol')).toBe('GPT-6.2 Sol')
    expect(modelName('GPT-6.1 Terra')).toBe('GPT-6.1 Terra')
    expect(modelName('')).toBe('Default model')
  })
  test('leaves other IDs and dated ones alone', () => {
    for (const id of ['qwen3:8b', 'my_model.gguf', 'gpt-oss-120b', 'gpt-5-2025-08-07', 'o4-mini']) expect(modelName(id)).toBe(id)
  })
  test('is found by the name it shows', () => {
    expect(filterModels([{ slug: 'claude-haiku-5-5' }], 'haiku 5.5')).toHaveLength(1)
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
