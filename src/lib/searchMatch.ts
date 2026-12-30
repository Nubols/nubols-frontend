/** The words of a search, as the runtime looks for them: each one anywhere, also inside a word, in any case. */
export function searchPattern(query: string): RegExp | null {
  const words = [...new Set(query.trim().toLowerCase().split(/\s+/).filter(Boolean))]
  if (!words.length) return null
  // The longest first: "tests" is not marked as "test" when both are searched.
  words.sort((a, b) => b.length - a.length)
  return new RegExp(`(${words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
}

/** The text in pieces, in turns: outside a match, a match, outside… */
export const matchPieces = (text: string, pattern: RegExp | null): string[] => pattern ? text.split(pattern) : [text]

/**
 * A line of text that shows its first match: the runtime sends more of what is
 * before it than a narrow line has room for. At most `before` characters stay
 * in front of it, from the start of a word, and "…" says that it was cut.
 */
export function fromMatch(text: string, pattern: RegExp | null, before: number): string {
  const at = pattern ? text.search(pattern) : -1
  if (at <= before) return text
  const from = at - before, word = text.slice(from, at).search(/\s\S/)
  return `…${text.slice(word < 0 ? from : from + word + 1)}`
}
