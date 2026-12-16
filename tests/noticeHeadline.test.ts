import { expect, test } from 'bun:test'
import { noticeHeadline } from '../src/lib/noticeHeadline'

test('a finished terminal reads without its exit code or line count', () => {
  expect(noticeHeadline("Terminal 'bash-26' finished: exit 0 after 3m 2s, 181 lines of output.")).toBe("Terminal 'bash-26' finished after 3m 2s")
})

test('a failed terminal keeps its exit code', () => {
  expect(noticeHeadline("Terminal 'b' finished: exit 2 after 12s, 3 lines of output.")).toBe("Terminal 'b' failed with exit 2 after 12s")
})

test('other notices are unchanged', () => {
  expect(noticeHeadline('Subagent reviewer finished')).toBe('Subagent reviewer finished')
})
