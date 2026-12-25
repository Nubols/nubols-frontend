import { expect, test } from 'bun:test'
import { tags } from '@lezer/highlight'
import { CODE_THEMES } from '../src/theme/theme'
import { codeForeground, editorSyntaxStyle, prismSyntaxStyle } from '../src/lib/syntaxTheme'

test('chat, file previews, and editor share the Prism color palette', () => {
  for (const theme of ['dark', 'light'] as const) for (const { id } of CODE_THEMES) {
    const prism = prismSyntaxStyle(theme, id)
    expect(codeForeground(theme, id)).toBe(prism['code[class*="language-"]'].color)
    for (const [tag, token] of [[tags.keyword, 'keyword'], [tags.string, 'string'], [tags.comment, 'comment']] as const) {
      const className = editorSyntaxStyle(theme, id).style([tag])
      expect(className).toBeTruthy()
      expect(editorSyntaxStyle(theme, id).module.getRules()).toContain(`.${className} {color: ${String(prism[token].color)};`)
    }
  }
})
