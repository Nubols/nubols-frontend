import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { CommandOutput } from '../../src/components/chat/CommandOutput'

const text = (label: string) => ({ kind: 'text', label, values: [] })

describe('CommandOutput', () => {
  test('marks the current choice', () => {
    const html = renderToStaticMarkup(<CommandOutput content="" output={[]} data={{
      current: 'high', usage: '/effort low|high',
      choices: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High', description: 'Deeper' }],
    }} />)
    expect(html).toMatch(/aria-current="true"[^>]*>.*High/)
    expect(html).toContain('/effort low|high')
  })

  test('draws fields, usage hints, problems and list items', () => {
    const html = renderToStaticMarkup(<CommandOutput content="raw" data={{}} output={[
      { kind: 'heading', label: 'Active rules', values: [] },
      { kind: 'field', label: 'Directory', values: ['/tmp/project'] },
      text('Unknown effort: loud\nUsage: /effort low|high\n'),
      text('  configurer\n'),
      text('Added to safe list: ls *\n'),
    ]} />)
    expect(html).not.toContain('Active rules')
    expect(html).toContain('Directory')
    expect(html).toContain('/tmp/project')
    expect(html).toContain('color-status-danger')
    expect(html).toContain('<code')
    expect(html).toContain('configurer')
    expect(html).toContain('Added to the safe list')
    expect(html).not.toContain('raw')
  })

  test('falls back to the text when there is no structured output', () => {
    expect(renderToStaticMarkup(<CommandOutput content="Plain result" data={{}} />)).toContain('Plain result')
  })
})
