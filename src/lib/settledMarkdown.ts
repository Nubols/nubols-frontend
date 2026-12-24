import type { ReactElement } from 'react'

const MAX_CHARACTERS = 500_000
const kept = new Map<string, ReactElement>()
let characters = 0

/**
 * Finished text renders to the same elements every time, and parsing it is
 * most of the cost of opening a long chat. Keeps the elements of the texts
 * shown last, so a chat that was open before opens without parsing again.
 */
export function settledMarkdown(markdown: string, render: (markdown: string) => ReactElement): ReactElement {
  const found = kept.get(markdown)
  const element = found ?? render(markdown)
  if (found) kept.delete(markdown)
  else characters += markdown.length
  kept.set(markdown, element)
  for (const oldest of kept.keys()) {
    if (characters <= MAX_CHARACTERS) break
    kept.delete(oldest)
    characters -= oldest.length
  }
  return element
}
