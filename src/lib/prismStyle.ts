import type { CSSProperties } from 'react'
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism'
import { useCodeTheme, useThemePreference, type CodeThemeId, type ResolvedTheme } from '#nubols/theme/theme'

// Prism colors and code typography without the editor (CodeMirror) styles,
// so pages that only show code stay small.
export type PrismStyle = Record<string, CSSProperties>

export const codeTypography = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 'var(--text-ui-sm)',
  lineHeight: '1.25rem',
} as const

// Text, comment, number, keyword, property, string, function, link and
// interpolation, in the order of ORIGINAL below.
const CODE_COLORS: Record<Exclude<CodeThemeId, 'nubols'>, Record<ResolvedTheme, string>> = {
  ink: {
    dark: '#c6c7ca #76777a #aaaeb4 #d4d4d4 #a6b6c7 #9499a0 #a8c1da #98b8da #9da5b1',
    light: '#343538 #848689 #5a5e64 #4c4c4c #4e5c6c #656970 #425870 #3f5e7d #5c636f',
  },
  dusk: {
    dark: '#c8c5d0 #817d91 #e8b58d #c8a2e4 #eb99ac #9dd3b5 #a2baef #88cada #e09bc8',
    light: '#36343c #807c91 #76481f #6d4886 #8a3e53 #296045 #415687 #146070 #81416d',
  },
  vivid: {
    dark: '#dfe1e4 #7c8891 #f4bf3f #f87ef0 #ff7f78 #6fea77 #59c7ff #51dfdf #ff9649',
    light: '#333638 #707d86 #784500 #93158e #ac031b #006800 #006098 #006567 #9f2600',
  },
  earth: {
    dark: '#d2cab9 #887b6a #e4b066 #ec9475 #e3a09f #b3c385 #ccbe8a #87c1bd #f09080',
    light: '#3c3426 #8d7f6d #7c4c00 #954122 #844647 #515f1f #635621 #296663 #983c30',
  },
  glacier: {
    dark: '#c5cfd7 #717f8b #bcb7e8 #8bb7f0 #85c5df #8dd5c6 #8fd0e1 #72d0d0 #a0b2e8',
    light: '#2e373d #758491 #564f7c #315c91 #176179 #056155 #0f5d6c #006666 #48588a',
  },
}

// The same nine colours in the Prism styles, which the themes replace.
const ORIGINAL: Record<ResolvedTheme, readonly string[]> = {
  dark: ['hsl(220, 14%, 71%)', 'hsl(220, 10%, 40%)', 'hsl(29, 54%, 61%)', 'hsl(286, 60%, 67%)', 'hsl(355, 65%, 65%)', 'hsl(95, 38%, 62%)', 'hsl(207, 82%, 66%)', 'hsl(187, 47%, 55%)', 'hsl(5, 48%, 51%)'],
  light: ['hsl(230, 8%, 24%)', 'hsl(230, 4%, 64%)', 'hsl(35, 99%, 36%)', 'hsl(301, 63%, 40%)', 'hsl(5, 74%, 59%)', 'hsl(119, 34%, 47%)', 'hsl(221, 87%, 60%)', 'hsl(198, 99%, 37%)', 'hsl(344, 84%, 43%)'],
}

const made = new Map<string, PrismStyle>()

export function prismSyntaxStyle(theme: ResolvedTheme, code: CodeThemeId = 'nubols'): PrismStyle {
  const original = (theme === 'light' ? oneLight : oneDark) as PrismStyle
  if (code === 'nubols') return original
  const key = `${theme} ${code}`
  let style = made.get(key)
  if (!style) {
    const colors = CODE_COLORS[code][theme].split(' ')
    style = Object.fromEntries(Object.entries(original).map(([token, rule]) => {
      const index = ORIGINAL[theme].indexOf(String(rule.color))
      return [token, index < 0 ? rule : { ...rule, color: colors[index] }]
    }))
    made.set(key, style)
  }
  return style
}

export function codeForeground(theme: ResolvedTheme, code?: CodeThemeId): string {
  return String(prismSyntaxStyle(theme, code)['code[class*="language-"]']?.color ?? 'currentColor')
}

/** The mode and code theme in use, in the order the functions above take them. */
export function useSyntaxTheme(): [ResolvedTheme, CodeThemeId] {
  const { resolvedTheme } = useThemePreference()
  return [resolvedTheme, useCodeTheme()]
}
