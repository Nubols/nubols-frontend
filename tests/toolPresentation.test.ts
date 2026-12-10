import { expect, test } from 'bun:test'
import { commandDescription, commandText, labelIsCommandText, fallbackToolDisplay, isRulesDeferral, legacyEditDiff, parseUnifiedDiff, toolActivityDescription } from '../src/lib/toolPresentation'

test('tool display matches terminal naming and primary argument rules', () => {
  expect(fallbackToolDisplay('load_mcp', { name: 'github' })).toEqual({
    label: 'LoadMCP', primary: 'github', kind: 'silent',
  })
  expect(fallbackToolDisplay('list_files', { path: '.', glob: 'src/tools/*.cc' }).primary)
    .toBe('src/tools/*.cc')
})

test('unified Git patches become numbered semantic lines', () => {
  const lines = parseUnifiedDiff([
    'diff --git a/edit.txt b/edit.txt',
    '--- a/edit.txt',
    '+++ b/edit.txt',
    '@@ -5,3 +5,3 @@',
    ' bbb',
    '-ccc',
    '+cccc',
    ' dd',
  ].join('\n'))
  expect(lines).toEqual([
    { kind: 'context', text: 'bbb', oldLine: 5, newLine: 5 },
    { kind: 'remove', text: 'ccc', oldLine: 6 },
    { kind: 'add', text: 'cccc', newLine: 6 },
    { kind: 'context', text: 'dd', oldLine: 7, newLine: 7 },
  ])
})

test('tool activity uses concise natural-language descriptions', () => {
  expect(toolActivityDescription('bash', { cmd: 'git status' }, 'running'))
    .toBe('git status')
  expect(toolActivityDescription('shell', { command: 'bun test' }, 'complete'))
    .toBe('bun test')
  expect(toolActivityDescription('bash', {
    cmd: 'echo "hello world" > test.txt && cat test.txt\necho "--- file created ---"\nrm -v test.txt',
  }, 'complete')).toBe(
    'echo "hello world" > test.txt && cat test.txt; echo "--- file created ---"; rm -v test.txt',
  )
  expect(toolActivityDescription('bash', { cmd: 'cd ~/workspace/app && source ~/env.sh && make test' }, 'complete'))
    .toBe('make test')
  expect(toolActivityDescription('bash', { cmd: 'export PATH=/x:$PATH; gh pr list' }, 'failed')).toBe('gh pr list')
  expect(toolActivityDescription('bash', { cmd: 'cd /tmp' }, 'complete')).toBe('cd /tmp')
  expect(toolActivityDescription('edit_file', { path: 'src/App.tsx' }, 'complete'))
    .toBe('Edited file: src/App.tsx')
  expect(toolActivityDescription('list_subagents', {}, 'failed'))
    .toBe('Could not list subagents')
  expect(toolActivityDescription('load_skill', { name: 'frontend' }, 'running'))
    .toBe('Loading skill: frontend')
})

test('legacy replacements display removals before additions', () => {
  expect(legacyEditDiff({ old_text: 'old', new_text: 'new' })).toEqual([
    { kind: 'remove', text: 'old', oldLine: 1 },
    { kind: 'add', text: 'new', newLine: 1 },
  ])
})


test('large legacy replacements preserve both versions and numbering without an unbounded comparison', () => {
  const before = Array.from({ length: 10_000 }, (_, index) => `before ${index}`)
  const after = Array.from({ length: 10_000 }, (_, index) => `after ${index}`)
  const diff = legacyEditDiff({ old_text: ['header', ...before, 'footer'].join('\n'), new_text: ['header', ...after, 'footer'].join('\n') })
  expect(diff.filter(line => line.kind !== 'add').map(line => line.text)).toEqual(['header', ...before, 'footer'])
  expect(diff.filter(line => line.kind !== 'remove').map(line => line.text)).toEqual(['header', ...after, 'footer'])
  expect(diff.at(-1)).toEqual({ kind: 'context', text: 'footer', oldLine: 10_002, newLine: 10_002 })
})

test('small edits in large legacy files retain unchanged context', () => {
  const lines = Array.from({ length: 10_000 }, (_, index) => `line ${index}`)
  const updated = [...lines]
  updated[5_000] = 'replacement'
  const diff = legacyEditDiff({ old_text: lines.join('\n'), new_text: updated.join('\n') })
  expect(diff.filter(line => line.kind !== 'context')).toEqual([
    { kind: 'remove', text: 'line 5000', oldLine: 5001 },
    { kind: 'add', text: 'replacement', newLine: 5001 },
  ])
  expect(diff.at(-1)).toEqual({ kind: 'context', text: 'line 9999', oldLine: 10_000, newLine: 10_000 })
})


test('scoped rule refresh is a deferral, while real tool errors remain failures', () => {
  expect(isRulesDeferral({ status: 'rules_changed', deferred: true, error: 'Review updated rules' })).toBe(true)
  expect(isRulesDeferral({ error: 'File not found' })).toBe(false)
  expect(isRulesDeferral({ status: 'rules_changed', error: 'Unexpected result' })).toBe(false)
  expect(isRulesDeferral(null)).toBe(false)
})

test('a command or terminal still running after it returns is not called finished', () => {
  expect(toolActivityDescription('terminal', { action: 'start', name: 'bash-3' }, 'complete', { running: true, terminal: 'bash-3', output: '' }))
    .toBe('Running in terminal: bash-3')
  expect(toolActivityDescription('terminal', { action: 'start', name: 'build' }, 'complete', { running: false, terminal: 'build' }))
    .toBe('Ran in terminal: build')
  expect(toolActivityDescription('terminal', { action: 'read', name: 'build' }, 'running')).toBe('Reading terminal: build')
  expect(toolActivityDescription('terminal', { action: 'list' }, 'complete')).toBe('Listed terminals')
  expect(toolActivityDescription('bash', { cmd: 'bun test' }, 'complete', { running: true, terminal: 'bash-1', output: '' }))
    .toBe('Running in background: bun test')
})

test('a described command shows its description; the command stays available for the opened card', () => {
  const args = { cmd: 'cd ~/app && bun test --bail', description: 'Run the unit tests' }
  expect(toolActivityDescription('bash', args, 'running')).toBe('Run the unit tests')
  expect(toolActivityDescription('bash', args, 'complete', { running: true, terminal: 'bash-2', output: '' }))
    .toBe('Running in background: Run the unit tests')
  expect(commandDescription('bash', args)).toBe('Run the unit tests')
  expect(commandDescription('read_file', { description: 'x' })).toBe('')
  expect(commandText({ cmd: 'make \\\n  test' })).toBe('make \\\n  test')
  expect(toolActivityDescription('bash', { cmd: 'git status', description: '  ' }, 'complete')).toBe('git status')
})


test('only a raw shell command reads in the code font', () => {
  expect(labelIsCommandText('bash', { command: 'make test' })).toBe(true)
  expect(labelIsCommandText('bash', { command: 'make test', description: 'Run the tests' })).toBe(false)
  expect(labelIsCommandText('terminal', { action: 'read', id: 'bash-1' })).toBe(false)
  expect(labelIsCommandText('web_search', { query: 'x' })).toBe(false)
})
