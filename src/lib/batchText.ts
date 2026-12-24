interface StreamEvent { type: string; content?: unknown }

/** How long streamed text is gathered before it is shown. Its words fade in one after another over that time. */
export const TEXT_BATCH_MS = 50

/**
 * Joins the text (or thinking) that arrives within TEXT_BATCH_MS into one
 * event, so a fast model does not make the app render for every few letters.
 * The first text, and any other event, goes through at once and in order.
 */
export function batchText<T extends StreamEvent>(onEvent: (event: T) => void) {
  let waiting: T | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const flush = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    const event = waiting
    waiting = null
    if (event) onEvent(event)
  }
  const tick = () => {
    timer = null
    if (!waiting) return
    flush()
    timer = setTimeout(tick, TEXT_BATCH_MS)
  }
  const push = (event: T) => {
    if ((event.type !== 'text' && event.type !== 'thinking') || typeof event.content !== 'string') {
      flush()
      onEvent(event)
      return
    }
    if (waiting?.type === event.type) {
      waiting = { ...waiting, content: `${waiting.content as string}${event.content}` }
      return
    }
    if (waiting) flush()
    if (timer !== null) { waiting = event; return }
    onEvent(event)
    timer = setTimeout(tick, TEXT_BATCH_MS)
  }
  return { push, flush }
}
