/** Rows of cell text as a Markdown table; the first row is the header. */
export function tableMarkdown(rows: string[][]): string {
  const [header, ...body] = rows
  if (!header) return ''
  const line = (cells: string[]) => `| ${cells.map(cell => cell.replace(/\s+/g, ' ').trim().replaceAll('|', '\\|')).join(' | ')} |`
  return [line(header), line(header.map(() => '---')), ...body.map(line)].join('\n')
}
