/**
 * `next`, with each item that says the same as before being the earlier
 * object, and the earlier list itself when nothing changed: what is drawn from
 * them is then not drawn again.
 */
export function keepUnchanged<T extends { name: string }>(previous: T[], next: T[]): T[] {
  const before = new Map(previous.map(item => [item.name, item]))
  const kept = next.map(item => {
    const old = before.get(item.name)
    return old && (old === item || JSON.stringify(old) === JSON.stringify(item)) ? old : item
  })
  return kept.length === previous.length && kept.every((item, index) => item === previous[index]) ? previous : kept
}
