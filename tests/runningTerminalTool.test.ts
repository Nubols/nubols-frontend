import { expect, test } from 'bun:test'
import { terminalLeftRunning } from '../src/lib/runningTerminalsContext'

const item = { name: 'wait', command: 'sleep 60', started_at_ms: 10_000, running: true }
const call = { name: 'terminal', args: { action: 'start', name: 'wait', command: 'sleep 60' }, result: { running: true, terminal: 'wait' }, startedAtMs: 9_900 }

test('a started terminal is running until it leaves the list', () => {
  expect(terminalLeftRunning(call, [item])).toBe(item)
  expect(terminalLeftRunning(call, [])).toBeUndefined()
})

test('only the call that started it counts', () => {
  expect(terminalLeftRunning({ ...call, args: { action: 'read', name: 'wait' } }, [item])).toBeUndefined()
  expect(terminalLeftRunning({ ...call, args: { ...call.args, command: 'make' } }, [item])).toBeUndefined()
  expect(terminalLeftRunning({ ...call, startedAtMs: 60_000 }, [item])).toBeUndefined()
})

test('a command bash left in the background is matched by its terminal', () => {
  const bash = { name: 'bash', args: { cmd: 'make test' }, result: { running: true, terminal: 'bash-1' }, startedAtMs: 9_900 }
  const moved = { ...item, name: 'bash-1', command: 'make test' }
  expect(terminalLeftRunning(bash, [item, moved])).toBe(moved)
})
