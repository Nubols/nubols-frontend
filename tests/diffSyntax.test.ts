import { expect, test } from 'bun:test'
import { LanguageDescription } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { highlightDiffSyntax } from '../src/lib/diffSyntax'
import { editorSyntaxStyle } from '../src/lib/syntaxTheme'
import type { DiffLine } from '../src/lib/toolPresentation'

test('diffs use the same language parser and highlighter as the file editor', async () => {
  const language = LanguageDescription.matchFilename(languages, 'fibonacci.py')
  expect(language).not.toBeNull()
  const support = await language!.load()
  const lines: DiffLine[] = [
    { kind: 'context', text: 'if __name__ == "__main__":', oldLine: 24, newLine: 24 },
    { kind: 'remove', text: '    print(old)', oldLine: 25 },
    { kind: 'add', text: '    print(new)', newLine: 25 },
  ]
  const tokens = highlightDiffSyntax(lines, support, editorSyntaxStyle('dark'))

  expect(tokens.map(row => row.map(token => token.text).join(''))).toEqual(lines.map(line => line.text))
  expect(tokens[0].find(token => token.text === 'if')?.className).toBeTruthy()
  expect(tokens[1].find(token => token.text.includes('old'))?.className).toBeTruthy()
  expect(tokens[2].find(token => token.text.includes('new'))?.className).toBeTruthy()
})
