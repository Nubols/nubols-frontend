import { HighlightStyle } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import type { CodeThemeId, ResolvedTheme } from '#nubols/theme/theme'
import { codeForeground, prismSyntaxStyle } from '#nubols/lib/prismStyle'

export { codeForeground, codeTypography, prismSyntaxStyle, useSyntaxTheme } from '#nubols/lib/prismStyle'

function editorStyle(theme: ResolvedTheme, code: CodeThemeId): HighlightStyle {
  const prism = prismSyntaxStyle(theme, code)
  const color = (token: string) => String(prism[token]?.color ?? codeForeground(theme, code))
  return HighlightStyle.define([
    { tag: tags.comment, color: color('comment'), fontStyle: 'italic' },
    { tag: tags.keyword, color: color('keyword') },
    { tag: [tags.number, tags.bool, tags.null, tags.atom], color: color('number') },
    { tag: [tags.string, tags.character, tags.attributeValue, tags.regexp], color: color('string') },
    { tag: [tags.typeName, tags.className, tags.attributeName], color: color('class-name') },
    { tag: [tags.propertyName, tags.tagName, tags.heading], color: color('property') },
    { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: color('function') },
    { tag: [tags.variableName, tags.operator], color: color('variable') },
    { tag: [tags.link, tags.url], color: color('url') },
    { tag: tags.strong, fontWeight: 'bold' },
    { tag: tags.emphasis, fontStyle: 'italic' },
  ])
}

const made = new Map<string, HighlightStyle>()

/** The same object each time, so callers can compare it. */
export function editorSyntaxStyle(theme: ResolvedTheme, code: CodeThemeId = 'nubols'): HighlightStyle {
  const key = `${theme} ${code}`
  const style = made.get(key) ?? editorStyle(theme, code)
  made.set(key, style)
  return style
}
