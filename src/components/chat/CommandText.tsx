import { PrismLight } from 'react-syntax-highlighter'
import { codeLanguage } from '#nubols/lib/codeLanguages'
import { prismSyntaxStyle } from '#nubols/lib/prismStyle'
import { useThemePreference } from '#nubols/theme/theme'

// Colours only: the row sets the font, and the text wraps with it.
const inherit = { display: 'inline', background: 'none', padding: 0, margin: 0, font: 'inherit', color: 'inherit', textShadow: 'none', whiteSpace: 'inherit', wordBreak: 'inherit', overflow: 'visible' } as const

/** A shell command, highlighted, inline in the text around it. */
export function CommandText({ command }: { command: string }) {
  const { resolvedTheme } = useThemePreference()
  // Very long scripts (a whole file in a heredoc) stay plain.
  if (command.length > 20_000) return command
  return <PrismLight language={codeLanguage('bash')} style={prismSyntaxStyle(resolvedTheme)} PreTag="span" CodeTag="span"
    customStyle={inherit} codeTagProps={{ style: inherit }}>{command}</PrismLight>
}
