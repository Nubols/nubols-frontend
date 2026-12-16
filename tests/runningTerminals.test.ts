import { expect, test } from 'bun:test'
import { runningTerminalsSummary, runningTime, terminalLabel } from '../src/lib/runningTerminals'

const terminal = (command: string, description?: string) => ({ name: 'bash-1', command, description, started_at_ms: 0, running: true })

test('labels a terminal by its description, else its command, else shell', () => {
  expect(terminalLabel(terminal('make test', 'Run the unit tests'))).toBe('Run the unit tests')
  expect(terminalLabel(terminal('  make -j3 test\nmake lint', '  '))).toBe('make -j3 test')
  expect(terminalLabel(terminal(''))).toBe('shell')
})

test('summarises one terminal with its label and several by count', () => {
  expect(runningTerminalsSummary([])).toBe('')
  expect(runningTerminalsSummary([terminal('sleep 60', 'Wait a minute')])).toBe('1 terminal running · Wait a minute')
  expect(runningTerminalsSummary([terminal('a'), terminal('b')])).toBe('2 terminals running')
})

test('formats running time', () => {
  expect(runningTime(0, 12_400)).toBe('12s')
  expect(runningTime(0, 184_000)).toBe('3m 4s')
  expect(runningTime(0, 3_900_000)).toBe('1h 5m')
  expect(runningTime(5_000, 0)).toBe('0s')
})
