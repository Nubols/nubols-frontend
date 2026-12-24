import { expect, test } from 'bun:test'
import { ordinaryPolicies, shownPolicy, withToolPolicy } from '../src/lib/toolPolicy'

const ordinary = ordinaryPolicies({ bash: 'allow', read_file: 'allow', web_search: 'allow' })

test('the Default agent shows its ordinary tools, with the shell asking', () => {
  expect(ordinary).toEqual({ bash: 'ask', read_file: 'allow', web_search: 'allow' })
})

test('turning one tool off on Default keeps the others', () => {
  expect(withToolPolicy({}, 'web_search', '', ordinary)).toEqual({ bash: 'ask', read_file: 'allow', web_search: 'deny' })
  expect(shownPolicy('deny')).toBe('')
})

test('a named agent lists only what was chosen', () => {
  expect(withToolPolicy({}, 'read_file', 'allow')).toEqual({ read_file: 'allow' })
})
