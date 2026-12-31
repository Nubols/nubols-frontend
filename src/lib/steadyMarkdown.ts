/** Longer than this after an opening mark, it is not a formula being written. */
const MAX_FORMULA = 600
/** A line that is only a mark so far: a list's, a heading's, a rule, a fence, a task's box. */
const ONLY_A_MARK = /^[\s>]*(?:[-*+]\s+\[[ xX]?\]?|(?:[-*+]|\d{1,9}[.)])?\s*(?:#{1,6}|[-*_=]+|`{1,2}|~{1,2}|\d{1,9}[.)]?)?)\s*$/
/** Where a word can start, so a mark there opens something. */
const BEFORE_A_WORD = /[\s([{"'“‘«¿¡—–>|/]/

/**
 * A reply that is still being written, without what its next words may turn
 * into something else. By itself Markdown shows that literally first: "**" that
 * vanish, a table as a line with bars, a line that becomes a heading for a
 * moment because of the "-" of the list after it, a link's address. Each made
 * the text jump. Here an open mark counts as closed, and one with nothing
 * after it waits for its first word.
 */
export function steadyMarkdown(markdown: string): string {
  const lastBreak = markdown.lastIndexOf('\n')
  const fence = openFence(markdown)
  if (fence) {
    if (fence.at > lastBreak) return markdown.slice(0, fence.at) // its language may still grow
    const last = markdown.slice(lastBreak + 1).trim()
    return last && fence.mark.startsWith(last) ? markdown.slice(0, lastBreak) : markdown
  }
  let text = withoutOpenFormula(markdown)
  text = withoutTableStart(text)
  const start = text.lastIndexOf('\n') + 1
  const written = text.slice(start), line = steadyLine(written)
  return ONLY_A_MARK.test(written) || ONLY_A_MARK.test(line) ? text.slice(0, Math.max(0, start - 1)) : text.slice(0, start) + line
}

function openFence(markdown: string): { at: number; mark: string } | null {
  let open: { at: number; mark: string } | null = null
  for (const match of markdown.matchAll(/^[ \t>]*(?:[-*+]\s+|\d{1,9}[.)]\s+)?(`{3,}|~{3,})(.*)$/gm)) {
    const [, mark, rest] = match
    if (!open) { if (mark[0] === '~' || !rest.includes('`')) open = { at: match.index, mark } }
    else if (mark[0] === open.mark[0] && mark.length >= open.mark.length && !rest.trim()) open = null
  }
  return open
}

function withoutOpenFormula(text: string): string {
  const prose = text.replace(/(`+)[^`]*?\1/g, code => ' '.repeat(code.length))
  const marks = [...prose.matchAll(/\$\$/g)]
  const at = Math.max(marks.length % 2 ? marks.at(-1)!.index : -1, unclosed(prose, '\\[', '\\]'), unclosed(prose, '\\(', '\\)'))
  return at >= 0 && text.length - at <= MAX_FORMULA ? text.slice(0, at) : text
}
function unclosed(text: string, open: string, close: string): number {
  const at = text.lastIndexOf(open)
  return at >= 0 && !text.includes(close, at) ? at : -1
}

/** A table is one once the line under its header is whole. */
function withoutTableStart(text: string): string {
  const ended = text.endsWith('\n'), lines = (ended ? text.slice(0, -1) : text).split('\n')
  let first = lines.length
  while (first > 0 && /^\s*\|/.test(lines[first - 1])) first--
  const rows = lines.length - first
  if (rows === 1 || (rows === 2 && !ended && /^[\s|:-]*$/.test(lines[first + 1]))) return lines.slice(0, first).join('\n')
  return rows > 2 && /^\s*\|\s*$/.test(lines.at(-1)!) ? lines.slice(0, -1).join('\n') : text
}

interface OpenMark { mark: string; /** Where its text starts. */ at: number }

/** The line being written, with its open marks closed. */
function steadyLine(line: string): string {
  let out = ''
  const open: OpenMark[] = []
  for (let index = 0; index < line.length;) {
    const rest = line.slice(index), char = line[index]
    if (char === '\\') {
      if (rest.length === 1) break
      out += rest.slice(0, 2)
      index += 2
      continue
    }
    if (char === '`') {
      const mark = /^`+/.exec(rest)![0], end = line.indexOf(mark, index + mark.length)
      if (end >= 0) { out += line.slice(index, end + mark.length); index = end + mark.length; continue }
      const code = rest.slice(mark.length).replace(/`+$/, '')
      if (code.trim()) return close(out + mark + code + mark, open)
      break
    }
    if (char === '[' || rest.startsWith('![')) {
      const image = char === '!', from = index + (image ? 2 : 1), end = line.indexOf(']', from)
      const target = end >= 0 && line[end + 1] === '('
      if (end >= 0 && end + 1 < line.length && (!target || line.includes(')', end))) {
        out += line.slice(index, from) // a whole link, or only brackets
        index = from
        continue
      }
      if (image || rest.startsWith('[^')) break
      if (target) { out += `[${line.slice(from, end)}](#)`; break }
      const name = steadyLine(line.slice(from, end >= 0 ? end : undefined)) // its address may follow
      return close(out + name, open)
    }
    if (char === '*' || char === '_' || char === '~') {
      const mark = new RegExp(`^\\${char}+`).exec(rest)![0], after = line[index + mark.length], before = line[index - 1]
      index += mark.length
      const closes = open.length > 0 && before !== undefined && !/\s/.test(before)
      if (after === undefined) { // half of what closes or opens something
        if (!closes && before !== undefined && !BEFORE_A_WORD.test(before)) out += mark
        break
      }
      out += mark
      if (closes && open.at(-1)?.mark === mark) open.pop()
      else if (!/\s/.test(after) && (before === undefined || BEFORE_A_WORD.test(before)) && mark.length <= 3 && (char !== '~' || mark.length === 2)) open.push({ mark, at: out.length })
      continue
    }
    out += char
    index++
  }
  return close(out, open)
}

function close(text: string, open: OpenMark[]): string {
  let out = open.length ? text.trimEnd() : text
  // One with nothing after it yet goes; the others end here.
  for (const { mark, at } of [...open].reverse()) out = out.length <= at ? out.slice(0, at - mark.length).trimEnd() : out + mark
  return out
}
