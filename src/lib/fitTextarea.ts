/** Styles that decide how a textarea's text wraps and how tall its lines are. */
const TEXT_STYLES = ['font', 'letterSpacing', 'wordSpacing', 'textIndent', 'tabSize', 'padding', 'border', 'boxSizing', 'whiteSpace', 'overflowWrap', 'wordBreak'] as const

/**
 * Sizes a textarea to its text, up to `max` pixels, without ever collapsing
 * it. Measuring by setting its height to `auto` lays the page out with a
 * one-line composer: the chat above gets taller for a moment and the browser
 * moves a chat scrolled to its end, so with two or more lines typed every key
 * made the conversation jump and glide back. A hidden copy is measured instead.
 */
export function fitTextarea(textarea: HTMLTextAreaElement, max: number) {
  const copy = document.createElement('textarea')
  const style = getComputedStyle(textarea)
  for (const name of TEXT_STYLES) copy.style[name] = style[name]
  Object.assign(copy.style, {
    position: 'fixed', top: '0', left: '0', visibility: 'hidden', pointerEvents: 'none',
    width: `${textarea.offsetWidth}px`, height: '0', minHeight: '0', overflow: 'hidden',
  })
  copy.tabIndex = -1
  copy.setAttribute('aria-hidden', 'true')
  copy.rows = 1
  copy.value = textarea.value
  document.body.append(copy)
  const height = `${Math.min(copy.scrollHeight, max)}px`
  copy.remove()
  if (textarea.style.height !== height) textarea.style.height = height
}
