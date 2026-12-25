import { memo, useMemo } from 'react'
import { createElement as createSyntaxElement, type createElementProps } from 'react-syntax-highlighter'
import { refractor } from 'refractor/all'
import { splitSyntaxNodesAtLineBreaks } from '#nubols/lib/workspaceSyntax'
import { prismSyntaxStyle, codeTypography } from '#nubols/lib/syntaxTheme'
import { useThemePreference } from '#nubols/theme/theme'

/** Highlighted text with its line numbers; long lines wrap. */
export const NumberedCodeContent = memo(function NumberedCodeContent({ content, language }: { content: string; language: string }) {
  const { resolvedTheme } = useThemePreference()
  const syntaxStyle = prismSyntaxStyle(resolvedTheme)
  const rows = useMemo(() => {
    const syntaxTree = content.length <= 100_000 && refractor.registered(language)
      ? refractor.highlight(content, language) : null
    return syntaxTree
      ? splitSyntaxNodesAtLineBreaks(syntaxTree.children as createElementProps['node'][])
      : content.split('\n').map(line => [{ type: 'text' as const, value: line }])
  }, [content, language])
  const gutterWidth = `calc(${String(rows.length).length}ch + 1.25rem)`
  return (
    <pre
      style={{
        ...syntaxStyle['pre[class*="language-"]'],
        boxSizing: 'border-box',
        width: '100%',
        maxWidth: '100%',
        margin: 0,
        padding: '1rem 1rem 1rem 0',
        background: 'transparent',
        ...codeTypography,
        overflowX: 'hidden',
        tabSize: 4,
      }}
    >
      <code
        style={{
          ...syntaxStyle['code[class*="language-"]'],
          display: 'block',
          width: '100%',
          maxWidth: '100%',
          fontFamily: 'inherit',
          whiteSpace: 'normal',
          background: 'transparent',
        }}
      >
        {rows.map((tokens, rowIndex) => (
          <div
            key={`line-${rowIndex + 1}`}
            style={{
              display: 'grid',
              gridTemplateColumns: `${gutterWidth} minmax(0, 1fr)`,
              width: '100%',
              minWidth: 0,
              minHeight: '1.25rem',
              lineHeight: '1.25rem',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                boxSizing: 'border-box',
                width: '100%',
                minWidth: 0,
                paddingLeft: '0.5rem',
                paddingRight: '0.75rem',
                color: 'var(--color-text-disabled)',
                textAlign: 'right',
                whiteSpace: 'nowrap',
                userSelect: 'none',
              }}
            >
              {rowIndex + 1}
            </span>
            <span
              style={{
                display: 'block',
                minWidth: 0,
                whiteSpace: 'pre-wrap',
                overflowWrap: 'break-word',
              }}
            >
              {tokens.map((node, nodeIndex) => createSyntaxElement({
                node,
                stylesheet: syntaxStyle,
                useInlineStyles: true,
                key: `${rowIndex}-${nodeIndex}`,
              }))}
            </span>
          </div>
        ))}
      </code>
    </pre>
  )
})
