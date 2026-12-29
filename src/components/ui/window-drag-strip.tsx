import { WINDOW_CHROME } from '#nubols/lib/windowChrome'

/** Moves the window by the top edge of a dialog's backdrop, which covers the app's own title bar. */
export function WindowDragStrip() {
  // As tall as the title bar. The dialog is drawn after it, so it stays on top.
  if (!document.querySelector(WINDOW_CHROME)) return null
  return <div data-tauri-drag-region data-window-drag-strip aria-hidden="true" className="absolute inset-x-0 top-0 h-9" />
}
