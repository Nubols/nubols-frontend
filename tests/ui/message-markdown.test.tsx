import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { MessageBubble } from '../../src/components/chat/MessageBubble'

function assistantMessage(content: string) {
  return {
    id: 'markdown-test',
    role: 'assistant' as const,
    blocks: [{ type: 'text' as const, content }],
  }
}

describe('assistant Markdown', () => {
  test('renders a fenced block without a language as a plain-text code block', () => {
    const content = [
      '```',
      'workspace/',
      '├── Minecraft/',
      '│   └── minecraft_server.jar',
      '└── potato.txt',
      '```',
    ].join('\n')

    const markup = renderToStaticMarkup(<MessageBubble message={assistantMessage(content)} />)

    expect(markup).toContain('data-markdown-code-block="true"')
    expect(markup).toContain('aria-label="Copy code"')
    expect(markup).toContain('workspace/')
    expect(markup).toContain('minecraft_server.jar')
    expect(markup).toContain('>text</span>')
  })

  test('keeps single-backtick code inline', () => {
    const markup = renderToStaticMarkup(
      <MessageBubble message={assistantMessage('Run `git status` next.')} />,
    )

    expect(markup).not.toContain('data-markdown-code-block="true"')
    expect(markup).toContain('git status')
  })

  test('constrains tables and code blocks to the message width', () => {
    const markup = renderToStaticMarkup(
      <MessageBubble message={assistantMessage([
        '| Name | Value |',
        '| --- | --- |',
        '| long | unbroken-value-that-must-not-resize-the-chat-viewport |',
        '',
        '```sh',
        'printf very-long-unbroken-command-that-scrolls-inside-the-code-block',
        '```',
      ].join('\n'))} />,
    )

    expect(markup).toContain('max-w-full overflow-x-auto')
    expect(markup).toContain('data-markdown-code-block="true"')
    expect(markup).toContain('min-w-0 max-w-full')
  })

  test('places turn file changes before message actions without an inline diff preview', () => {
    const markup = renderToStaticMarkup(
      <MessageBubble
        message={assistantMessage('Updated the file.')}
        turnChanges={[{
          id: 'change-1',
          path: 'src/example.ts',
          operation: 'modify',
          status: 'applied',
          patch: '@@ -1 +1 @@\n-old version\n+new version',
        }]}
        onOpenReviewChange={() => {}}
      />,
    )

    const summaryPosition = markup.indexOf('aria-label="Files changed in this turn"')
    const actionsPosition = markup.indexOf('aria-label="Copy message"')
    expect(summaryPosition).toBeGreaterThanOrEqual(0)
    expect(summaryPosition).toBeLessThan(actionsPosition)
    expect(markup).toContain('src/example.ts')
    expect(markup).toContain('>+1</span>')
    expect(markup).toContain('>−1</span>')
    expect(markup).toContain('min-h-(--control-height-md) items-center justify-between gap-3 px-3 py-1')
    expect(markup).toContain('leading-6 font-mono text-white/40 select-none')
    expect(markup).toContain('font-mono text-ui-xs text-[var(--color-status-success)]')
    expect(markup).toContain('font-mono text-ui-xs text-[var(--color-status-danger)]')
    expect(markup).not.toContain('border-[var(--color-border-subtle)]')
    expect(markup).not.toContain('divide-y divide-[var(--color-border-subtle)]')
    expect(markup).not.toContain('old version')
    expect(markup).not.toContain('new version')
    expect(markup).toContain('bg-[var(--color-surface-panel)]')
    expect(markup).toContain('bg-transparent')
    expect(markup).toContain('hover:bg-transparent hover:text-white/70')
    expect(markup).toContain('hover:bg-[var(--color-surface-hover)]')
    expect(markup).not.toContain('hover:bg-[var(--color-surface-panel)]')
  })

  test('only makes thinking expandable when details exist', () => {
    const summaryOnly = renderToStaticMarkup(<MessageBubble message={{
      id: 'thinking-summary',
      role: 'assistant',
      blocks: [{ type: 'thinking', content: '**Checked the request**' }],
    }} />)
    const withDetails = renderToStaticMarkup(<MessageBubble message={{
      id: 'thinking-details',
      role: 'assistant',
      blocks: [{ type: 'thinking', content: '**Checked the request**\nReviewed the relevant files.' }],
    }} />)

    expect(summaryOnly).not.toContain('aria-expanded')
    expect(withDetails).toContain('aria-expanded="false"')
    expect(withDetails).toContain('max-h-[24rem] overflow-y-auto')
  })

  test('running thinking shares the tool sheen and tool headers align with message text', () => {
    const thinking = renderToStaticMarkup(<MessageBubble message={{
      id: 'running-thinking', role: 'assistant', streaming: true,
      blocks: [{ type: 'thinking', content: '**Checking files**\nReading the workspace.' }],
    }} />)
    const tool = renderToStaticMarkup(<MessageBubble message={{
      id: 'running-tool', role: 'assistant', streaming: true,
      blocks: [{ type: 'tool_call', name: 'Read File', args: { path: 'README.md' } }],
    }} />)

    expect(thinking).toContain('tool-activity-running')
    expect(tool).toContain('tool-activity-running')
    expect(tool).toContain('group/tool icon-row inline-flex min-w-0 max-w-full gap-2 rounded-lg py-1')
    expect(tool).not.toContain('rounded-lg px-1.5 py-1')

    const answered = renderToStaticMarkup(<MessageBubble message={{
      id: 'thinking-complete', role: 'assistant', streaming: true,
      blocks: [
        { type: 'thinking', content: '**Checked the files**' },
        { type: 'text', content: 'Here is the answer.' },
      ],
    }} />)
    expect(answered).not.toContain('tool-activity-running')
  })

  test('standalone bold titles have more space above than below without changing body paragraphs', () => {
    const markup = renderToStaticMarkup(<MessageBubble message={assistantMessage(
      'Introduction.\n\n**1. Check the workspace**\n\nRead the files with **care**.',
    )} />)
    expect(markup).toContain('mt-4 mb-1.5 first:mt-0')
    expect(markup.match(/class="break-words \[overflow-wrap:anywhere\] last:mb-0 mb-3"/g)?.length).toBe(2)
  })

  test('compaction matches chat typography and only animates while compacting', () => {
    const renderCompaction = (streaming: boolean) => renderToStaticMarkup(<MessageBubble message={{
      id: 'compaction', role: 'assistant', event: 'compaction', streaming,
      blocks: [{ type: 'compaction', content: '' }],
    }} />)
    const running = renderCompaction(true)
    const completed = renderCompaction(false)

    expect(running.replace(/<[^>]+>/g, '')).toContain('Compacting context...')
    expect(completed).toContain('Context compacted')
    for (const markup of [running, completed]) {
      expect(markup).toContain('text-ui-lg leading-7')
      expect(markup).not.toContain('run-spinner')
      expect(markup).not.toContain('animate-spin')
    }
    expect(running).toContain('tool-activity-running')
    expect(completed).not.toContain('tool-activity-running')
  })

  test('renders LaTeX math written with \\( \\) and \\[ \\] delimiters, and leaves prices as text', () => {
    const content = 'The chance is:\n\n\\[ P = 1-(1-p)^n \\]\n\nHere, \\(p=1/13{,}750\\) per chest. Prices: $5 and $10.'
    const markup = renderToStaticMarkup(<MessageBubble message={assistantMessage(content)} />)
    expect(markup).toContain('class="katex-display"')
    expect(markup.match(/class="katex"/g)?.length).toBe(2)
    expect(markup).not.toContain('\\(')
    expect(markup).not.toContain('\\[')
    expect(markup).toContain('$5 and $10')
  })

  test('preserves file:// workspace links so clicking opens the Files panel instead of navigating to current page', () => {
    const markup = renderToStaticMarkup(<MessageBubble message={assistantMessage(
      'Check [foo.cc](file:///home/nebula/workspace/src/foo.cc#L10-L20) and [bar.ts](src/bar.ts:42).',
    )} />)
    expect(markup).toContain('href="file:///home/nebula/workspace/src/foo.cc#L10-L20"')
    expect(markup).toContain('href="src/bar.ts:42"')
    expect(markup).not.toContain('href=""')
  })
})
