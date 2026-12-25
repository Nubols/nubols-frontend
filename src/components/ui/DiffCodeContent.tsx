import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { LanguageDescription, type LanguageSupport } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { cn } from '#nubols/lib/utils'
import { codeForeground, codeTypography, editorSyntaxStyle, useSyntaxTheme } from '#nubols/lib/syntaxTheme'
import { highlightDiffSyntax } from '#nubols/lib/diffSyntax'
import type { DiffLine } from '#nubols/lib/toolPresentation'

export function DiffCodeContent({ lines, path, className, style }: { lines: DiffLine[]; path: string; className?: string; style?: CSSProperties }) {
  const syntaxTheme = useSyntaxTheme()
  const syntaxStyle = editorSyntaxStyle(...syntaxTheme)
  const [loaded, setLoaded] = useState<{ path: string; support: LanguageSupport } | null>(null)
  useEffect(() => {
    let active = true
    const description = LanguageDescription.matchFilename(languages, path.split('/').at(-1) ?? path)
    if (description) void description.load().then(support => {
      if (active) setLoaded({ path, support })
    }).catch(() => { /* Unknown languages remain readable as plain text. */ })
    return () => { active = false }
  }, [path])
  const highlighted = useMemo(() => loaded?.path === path && lines.reduce((size, line) => size + line.text.length, 0) < 100_000
    ? highlightDiffSyntax(lines, loaded.support, syntaxStyle) : null,
  [lines, loaded, path, syntaxStyle])
  const numberWidth = lines.reduce((width, line) => Math.max(width, String(line.oldLine ?? '').length, String(line.newLine ?? '').length), 1)
  // Equal space on both sides of the longest line number; the gutter shares the code's background.
  const gutterWidth = `calc(${numberWidth}ch + 1.5rem)`

  return <div className={cn('w-full min-w-0', className)} style={{ ...codeTypography, ...style, color: codeForeground(...syntaxTheme) }}>
    <style>{syntaxStyle.module?.getRules()}</style>
    {lines.map((line, index) => {
      if (line.kind === 'meta') return <div key={index} className="my-1 bg-[var(--color-status-info-surface)] py-0.5 text-[var(--color-status-info)] break-words whitespace-pre-wrap [overflow-wrap:anywhere]" style={{ paddingLeft: `calc(${gutterWidth} + 0.5rem)` }}>{line.text}</div>
      const number = line.kind === 'remove' ? line.oldLine : line.newLine ?? line.oldLine
      return <div
        key={index}
        data-diff-kind={line.kind}
        className={cn('relative grid w-full min-w-0', line.kind === 'add' && 'bg-[var(--color-status-success-surface)]', line.kind === 'remove' && 'bg-[var(--color-status-danger-surface)]')}
        style={{ gridTemplateColumns: `${gutterWidth} minmax(0, 1fr)` }}
      >
        {line.kind !== 'context' && <><span aria-hidden="true" className={cn('absolute inset-y-0 left-0 z-10 w-[2px]', line.kind === 'add' ? 'bg-[var(--color-status-success-strong)]' : 'bg-[var(--color-status-danger-strong)]')} /><span className="sr-only">{line.kind === 'add' ? 'Added line' : 'Removed line'} </span></>}
        <span aria-hidden="true" className="min-w-0 whitespace-nowrap px-3 text-right tabular-nums text-[var(--color-text-disabled)] select-none">{number ?? ''}</span>
        <span className="min-w-0 pl-2 pr-4 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
          {highlighted?.[index]?.length ? highlighted[index].map((token, tokenIndex) => <span key={tokenIndex} className={token.className}>{token.text}</span>) : line.text}
        </span>
      </div>
    })}
  </div>
}
