// A line that can only start a new top-level paragraph or heading: it begins
// with a letter, bold text or a heading mark. Lists, tables, quotes, code and
// anything indented stay with what is above them.
const STARTS_BLOCK = /^(?:\p{L}|\*\*[^\s*]|#{1,6} \S)/u
// Link and footnote definitions apply to the whole text, so it stays whole.
const HAS_DEFINITIONS = /^ {0,3}\[[^\]\n]+\]:/m

/**
 * Splits a reply that is still being written into pieces that render to the
 * same blocks as the whole. Text added at the end only changes the last
 * piece, so the finished ones need no new render.
 */
export function splitMarkdown(markdown: string): string[] {
  if (HAS_DEFINITIONS.test(markdown)) return [markdown]
  const chunks: string[] = []
  let lines: string[] = []
  let fence: string | null = null
  let math = false
  let afterBlank = false
  for (const line of markdown.split('\n')) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) fence = null
    } else if (marker && !math) {
      fence = marker
    } else {
      if (afterBlank && !math && STARTS_BLOCK.test(line)) {
        chunks.push(lines.join('\n'))
        lines = []
      }
      if ((line.split('$$').length - 1) % 2) math = !math
    }
    lines.push(line)
    afterBlank = !line.trim()
  }
  chunks.push(lines.join('\n'))
  return chunks
}
