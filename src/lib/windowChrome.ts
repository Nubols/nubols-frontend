import type { CSSProperties } from 'react'

/**
 * How the host draws window controls around the shared UI.
 *
 * - `none`: a browser tab (Cloud). There is no title bar; nothing is reserved.
 * - `controls-right`: a frameless desktop window that draws its own minimize,
 *   maximize and close buttons at the top right (Windows, Linux).
 * - `controls-left`: a desktop window whose system buttons sit at the top left
 *   over the content (macOS "traffic lights").
 *
 * The UI never checks the platform itself. It lays out the title-bar strip from
 * the variables this returns, which the host sets on an ancestor element.
 */
export type WindowChrome = 'none' | 'controls-right' | 'controls-left'

export const DESKTOP_TITLEBAR_HEIGHT = '2.25rem'

export function windowChromeStyle(chrome: WindowChrome, options: { extraRightControls?: number } = {}): CSSProperties {
  if (chrome === 'none') return {}
  // Each extra host button (for example, a workspace tools toggle) is 2.75rem wide.
  const extra = (options.extraRightControls ?? 0) * 2.75
  return {
    '--desktop-titlebar-height': DESKTOP_TITLEBAR_HEIGHT,
    '--desktop-window-controls-width': chrome === 'controls-right' ? `${8.25 + extra}rem` : `${extra}rem`,
    // The system buttons cover the sidebar's top-left corner, so it starts below the strip.
    '--desktop-sidebar-top-inset': chrome === 'controls-left' ? DESKTOP_TITLEBAR_HEIGHT : '0px',
  } as CSSProperties
}

/** The window's buttons, which a desktop host draws above everything. */
export const WINDOW_CHROME = '[data-runtime-window-chrome]'

/** They and a dialog's drag strip are outside the dialog, but using them does not dismiss it. */
export function keepOpenForWindow(event: Event): void {
  if (event.target instanceof Element && event.target.closest(`${WINDOW_CHROME}, [data-window-drag-strip]`)) event.preventDefault()
}
