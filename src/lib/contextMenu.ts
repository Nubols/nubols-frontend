import type { HoverMenuItem } from '#nubols/components/ui/hover-menu'

export interface ContextMenuRequest {
  /** Where it opens, in window coordinates. */
  x: number
  y: number
  items: HoverMenuItem[]
}

let open: ((request: ContextMenuRequest) => void) | null = null

/** The workspace's menu host (ContextMenuHost) registers itself here. */
export function registerContextMenu(handler: (request: ContextMenuRequest) => void): () => void {
  open = handler
  return () => { if (open === handler) open = null }
}

/** Opens the app's own menu at the pointer, in place of the browser's. */
export function openContextMenu(event: { clientX: number; clientY: number; preventDefault: () => void }, items: HoverMenuItem[]): void {
  if (!open) return
  event.preventDefault()
  if (items.length > 0) open({ x: event.clientX, y: event.clientY, items })
}
