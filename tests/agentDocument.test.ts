import { expect, test } from 'bun:test'
import { changeAgentMarkdown, defaultInstructions, savedInstructions, draftFromAgent, isBuiltInAgent, toMarkdown, usesDefaultModel, withAgentChange } from '../src/lib/agentDocument'

const file = `---
description: Reviews: carefully
model: old/model
custom_key: kept
mcp: []
tools:
  bash: ask
  read_file: allow
rules:
  - house
thinking: true
---

# Review

---
model: text in the prompt
`

test('a card changes only its own setting', () => {
  expect(changeAgentMarkdown(file, { model: 'new/model' })).toBe(file.replace('old/model', 'new/model'))
  expect(changeAgentMarkdown(file, { model: null })).toBe(file.replace('model: old/model\n', ''))
  expect(changeAgentMarkdown(file, { tools: { bash: 'allow', web_search: 'ask', read_file: '' } }))
    .toBe(file.replace('  bash: ask\n  read_file: allow\n', '  bash: allow\n  web_search: ask\n'))
  expect(changeAgentMarkdown(file, { tools: {} })).toBe(file.replace('tools:\n  bash: ask\n  read_file: allow\n', ''))
  expect(changeAgentMarkdown(file, { icon: 'bug' })).toBe(file.replace('thinking: true\n---', 'thinking: true\nicon: bug\n---'))
  expect(changeAgentMarkdown(file, { reasoning_effort: 'high' })).toBe(file.replace('thinking: true\n', 'reasoning_effort: high\nthinking: true\n'))
  expect(changeAgentMarkdown(file, {})).toBe(file)
})

test('files without settings and with Windows line ends', () => {
  expect(changeAgentMarkdown('Be brief.\n', { security_mode: 'full' })).toBe('---\nsecurity_mode: full\n---\n\nBe brief.\n')
  expect(changeAgentMarkdown('---\r\nicon: bot\r\n---\r\nHi\r\n', { icon: 'star' })).toBe('---\r\nicon: star\r\n---\r\nHi\r\n')
})

test('the card shows a change before it is saved', () => {
  const agent = { name: 'reviewer', model: 'a', icon: '', tools: { bash: 'ask' } }
  expect(withAgentChange(agent, { model: null, icon: 'bug' })).toEqual({ name: 'reviewer', icon: 'bug', tools: { bash: 'ask' } })
  const base = { name: 'Default', icon: '', tools: { bash: 'deny' }, ordinary_tools: { bash: 'allow' }, profile: { tools: { bash: 'deny' } } }
  const reset = withAgentChange(base, { tools: {} })
  expect(reset.tools).toEqual({ bash: 'allow' })
  expect(reset.profile?.tools).toEqual({})
})

test('the editor keeps the icon and lists left empty on purpose', () => {
  const saved = toMarkdown(draftFromAgent({ name: 'a', icon: 'bug', mcp: [], prompt: 'Hi' }))
  expect(saved).toContain('icon: bug\n')
  expect(saved).toContain('mcp: []\n')
  expect(saved).not.toContain('rules')
})

test('built-in agents', () => {
  expect(['Default', 'configurer', 'reviewer'].map(isBuiltInAgent)).toEqual([true, true, false])
})

test("Default's instructions are kept in its file only once they differ from the shipped ones", () => {
  const shipped = 'You are Nubols.\n', none = { prompt: '', baseInstructions: true }, added = { prompt: 'Be brief.', baseInstructions: true }
  expect(defaultInstructions(none, shipped)).toBe('You are Nubols.')
  expect(savedInstructions('You are Nubols.', none, shipped)).toEqual(none)
  expect(defaultInstructions(added, shipped)).toBe('You are Nubols.\n\nBe brief.')
  expect(savedInstructions('You are Nubols.\n\nBe brief.', added, shipped)).toEqual(added)
  const own = savedInstructions('You are Bob.', added, shipped)
  expect(own).toEqual({ prompt: 'You are Bob.', baseInstructions: false })
  expect(defaultInstructions(own, shipped)).toBe('You are Bob.')
  expect(savedInstructions('You are Nubols.', own, shipped)).toEqual(none)
  expect(toMarkdown({ ...draftFromAgent({ name: 'Default' }), ...own })).toBe('---\nbase_instructions: false\nskills: []\n---\n\nYou are Bob.\n')
})

test('the default is a model and an effort', () => {
  expect(usesDefaultModel({ name: 'plain' })).toBe(true)
  expect(usesDefaultModel({ name: 'configurer', reasoning_effort: 'medium' })).toBe(false)
  expect(usesDefaultModel({ name: 'reviewer', model: 'a' })).toBe(false)
  expect(usesDefaultModel({ name: 'Default', model: 'a', reasoning_effort: 'low' })).toBe(true)
})
