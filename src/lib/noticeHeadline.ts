/**
 * "Terminal 'bash-1' finished: exit 0 after 3m 2s, 181 lines of output." reads
 * "Terminal 'bash-1' finished after 3m 2s": success is implied by the row not
 * being red. A failure keeps its exit code.
 */
export function noticeHeadline(line: string): string {
  const match = /^(Terminal '[^']*') finished: exit (-?\d+) after ([^,.]+(?:\.\d+)?[^,.]*)/.exec(line)
  if (!match) return line
  const [, terminal, code, time] = match
  return code === '0' ? `${terminal} finished after ${time}` : `${terminal} failed with exit ${code} after ${time}`
}
