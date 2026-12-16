import type { CSSProperties } from 'react'
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism'
import type { ResolvedTheme } from '#nubols/theme/theme'

// Prism colors and code typography without the editor (CodeMirror) styles,
// so pages that only show code stay small.
export type PrismStyle = Record<string, CSSProperties>

export const codeTypography = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 'var(--text-ui-sm)',
  lineHeight: '1.25rem',
} as const

export function prismSyntaxStyle(theme: ResolvedTheme): PrismStyle {
  return (theme === 'light' ? oneLight : oneDark) as PrismStyle
}

export function codeForeground(theme: ResolvedTheme): string {
  return String(prismSyntaxStyle(theme)['code[class*="language-"]']?.color ?? 'currentColor')
}
