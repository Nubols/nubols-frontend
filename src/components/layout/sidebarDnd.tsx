import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, useMemo } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  MeasuringStrategy,
  type Modifier,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
} from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from '#nubols/lib/utils'
import { hold, layoutRect } from '#nubols/lib/dragHold'

/**
 * Sidebar drag and drop. With a mouse, sessions and project headers drag
 * directly. One starts almost at once, and one that ends as soon as that was a
 * click by a hand that moved a little, so it clicks.
 * Touch screens reorder only in reorder mode, from each row's handle, since
 * holding a row opens its menu there.
 */

export type DragItem =
  | { type: 'chat'; name: string; group: string }
  | { type: 'project'; key: string }


/** Let go within this many pixels, it was a click. */
const CLICK_SLIP = 6
/** dnd-kit swallows clicks for 50 ms after a drag. */
const CLICK_AFTER_MS = 60

interface DndState {
  /** Touch reorder mode: rows drag from their handles only. */
  reordering: boolean
  /** The project a session is being dragged over, from another project. */
  targetGroup: string | null
  /** The held item follows a pointer, rather than the keyboard. */
  following: boolean
}
const IDLE: DndState = { reordering: false, targetGroup: null, following: false }
const DndStateContext = createContext<DndState>(IDLE)
const useSidebarDnd = () => useContext(DndStateContext)

const itemOf = (data: unknown) => (data as { item?: DragItem } | undefined)?.item

type SortData = { sortable?: { containerId: string; index: number } } | undefined
const sortOf = (data: unknown) => (data as SortData)?.sortable

let pointerY: number | undefined
const pointerOf = (event: { clientY: number } | { touches: { [index: number]: { clientY: number } } }) =>
  'touches' in event ? event.touches[0]?.clientY : event.clientY

/**
 * In its own list a session swaps with a family (a session and its
 * subagents) once its leading edge passes the middle of that family's parent
 * row, moving up, or of its last row, moving down; passing over the subagents
 * between does nothing. Compared with where the families sit in the layout,
 * so nothing flickers at the edge.
 */
const ownListCollision: CollisionDetection = args => {
  const from = sortOf(args.active.data.current)
  const pointer = args.pointerCoordinates
  if (!from || !pointer) return []
  const list = args.droppableContainers.flatMap(container => {
    const sort = sortOf(container.data.current)
    const node = container.node.current
    if (!sort || !node || sort.containerId !== from.containerId) return []
    return [{ container, index: sort.index, rect: layoutRect(node) }]
  })
  if (list.length === 0) return []
  const top = Math.min(...list.map(item => item.rect.top))
  const bottom = Math.max(...list.map(item => item.rect.bottom))
  const sidebar = list[0].rect
  if (pointer.y < top - 8 || pointer.y > bottom + 8 || pointer.x < sidebar.left || pointer.x > sidebar.right) return []
  const offset = hold.current?.offset ?? 0
  const height = hold.current?.height ?? 0
  let target = from.index
  for (const { container, index, rect } of list) {
    const row = container.node.current?.querySelector('.session-row')?.getBoundingClientRect().height ?? 36
    const top = pointer.y - offset
    const bottom = top + Math.max(height, row)
    if (index < from.index && top < rect.top + row / 2) target = Math.min(target, index)
    if (index > from.index && bottom > rect.bottom - row / 2) target = Math.max(target, index)
  }
  if (hold.current) hold.current.slot = target
  const hit = list.find(item => item.index === target)
  return hit ? [{ id: hit.container.id, data: { droppableContainer: hit.container, value: 0 } }] : []
}

/**
 * A held folder follows the pointer, and a neighbour makes room once the
 * folder's leading edge passes that neighbour's middle. Compared with where
 * the folders sat when the drag started, so nothing flickers at the edge.
 */
const folderCollision: CollisionDetection = args => {
  const from = sortOf(args.active.data.current)
  const pointer = args.pointerCoordinates
  if (!from || !pointer || !hold.current) return closestCenter(args)
  const top = pointer.y - hold.current.offset
  const bottom = top + hold.current.height
  let target = from.index
  let hit: (typeof args.droppableContainers)[number] | undefined
  for (const container of args.droppableContainers) {
    const index = sortOf(container.data.current)?.index
    if (index === undefined || !container.node.current) continue
    if (index === from.index) { hit ??= container; continue }
    const rect = layoutRect(container.node.current)
    const middle = (rect.top + rect.bottom) / 2
    if (index < from.index ? top < middle && index < target : bottom > middle && index > target) {
      target = index
      hit = container
    }
  }
  return hit ? [{ id: hit.id, data: { droppableContainer: hit, value: 0 } }] : []
}

/** A held folder moves up and down only, and stays within the list. */
const keepFolderInList: Modifier = ({ active, transform }) => {
  if (itemOf(active?.data.current)?.type !== 'project') return transform
  if (!hold.current?.list) return { ...transform, x: 0 }
  const list = hold.current.list.getBoundingClientRect()
  const start = hold.current.startY - hold.current.offset
  const top = Math.max(list.top, Math.min(start + transform.y - hold.current.slip, list.bottom - hold.current.height))
  return { ...transform, x: 0, y: top - start }
}

/** Sessions land as above in their own list, else on the session under the
 *  pointer, else on that project. Projects only reorder among projects. */
const collisions: CollisionDetection = args => {
  const type = itemOf(args.active.data.current)?.type
  const ofType = (kind: DragItem['type']) => args.droppableContainers.filter(container => itemOf(container.data.current)?.type === kind)
  if (type === 'project') return folderCollision({ ...args, droppableContainers: ofType('project') })
  const own = ownListCollision(args)
  if (own.length) return own
  const within = pointerWithin(args)
  const typeOf = (id: string | number) => itemOf(args.droppableContainers.find(container => container.id === id)?.data.current)?.type
  const chats = within.filter(collision => typeOf(collision.id) === 'chat')
  if (chats.length) return chats
  const projects = within.filter(collision => typeOf(collision.id) === 'project')
  if (projects.length) return projects
  return closestCenter({ ...args, droppableContainers: ofType('chat') })
}


const modifiers = [keepFolderInList]

export interface DropResult {
  active: DragItem
  over: DragItem
  /** Index of the dragged and target items when both are in one list. */
  sameList: { from: number; to: number } | null
}

export function SidebarDnd({ enabled, reordering, onDrop, onTargetGroup, onOver, renderOverlay, children }: {
  enabled: boolean
  reordering: boolean
  /** The drop. `active` is the item as the drag started (its own project). */
  onDrop: (drop: DropResult) => void
  /** The project a session is dragged over, from another project; null when none. */
  onTargetGroup: (group: string | null) => void
  /** What the held item (as it started) is over, and whether the pointer is
   *  in its lower half; both null when the drag ends. */
  onOver?: (active: DragItem | null, over: DragItem | null, lowerHalf?: boolean, pointerY?: number) => void
  renderOverlay: (item: Extract<DragItem, { type: 'chat' }>) => ReactNode
  children: ReactNode
}) {
  const [active, setActive] = useState<DragItem | null>(null)
  const [following, setFollowing] = useState(false)
  const [targetGroup, setTargetGroup] = useState<string | null>(null)
  const justDropped = useRef(false)
  const started = useRef<DragItem | null>(null)
  const mouse = useSensor(MouseSensor, { activationConstraint: { distance: 2 } })
  const touch = useSensor(TouchSensor, { activationConstraint: { distance: 4 } })
  const keyboard = useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  const all = useSensors(mouse, touch, keyboard)
  const mouseOnly = useSensors(mouse)
  // Where the pointer is as a drag starts, a few pixels on from where it was grabbed.
  useEffect(() => {
    const note = (event: MouseEvent | TouchEvent) => { pointerY = pointerOf(event) }
    document.addEventListener('mousemove', note, true)
    document.addEventListener('touchmove', note, true)
    return () => { document.removeEventListener('mousemove', note, true); document.removeEventListener('touchmove', note, true) }
  }, [])
  // No tooltips while something is held (tooltip.tsx).
  useEffect(() => {
    if (!active) return
    document.documentElement.toggleAttribute('data-dragging', true)
    return () => { document.documentElement.toggleAttribute('data-dragging', false) }
  }, [active])
  const finish = () => {
    setActive(null)
    setTargetGroup(null)
    onTargetGroup(null)
    onOver?.(null, null)
    // The mouseup that ends a drag also clicks the row under it.
    justDropped.current = true
    window.setTimeout(() => { justDropped.current = false }, 0)
  }
  const furthest = useRef(0)
  const end = (event: DragEndEvent) => {
    const from = started.current
    const to = itemOf(event.over?.data.current)
    finish()
    if (event.activatorEvent instanceof MouseEvent && furthest.current <= CLICK_SLIP) {
      const pressed = (event.activatorEvent.target as Element | null)?.closest<HTMLElement>('button, a, [role="button"]')
      window.setTimeout(() => pressed?.click(), CLICK_AFTER_MS)
      return
    }
    if (!from || !to) return
    const fromSort = (event.active.data.current as { sortable?: { containerId: string; index: number } }).sortable
    const toSort = (event.over?.data.current as { sortable?: { containerId: string; index: number } } | undefined)?.sortable
    const sameList = fromSort && toSort && fromSort.containerId === toSort.containerId
      ? { from: fromSort.index, to: toSort.index }
      : null
    onDrop({ active: from, over: to, sameList })
  }
  const over = (event: DragMoveEvent) => {
    const from = started.current
    const to = itemOf(event.over?.data.current)
    const start = event.activatorEvent as PointerEvent | TouchEvent
    const pointerY = ('touches' in start ? start.touches[0]?.clientY ?? 0 : start.clientY) + event.delta.y
    const rect = event.over?.rect
    onOver?.(from, to ?? null, rect ? pointerY > rect.top + rect.height / 2 : false, pointerY)
  }
  const state = useMemo(() => ({ reordering, targetGroup, following }), [reordering, targetGroup, following])
  if (!enabled) return <DndStateContext.Provider value={IDLE}>{children}</DndStateContext.Provider>
  return (
    <DndStateContext.Provider value={state}>
      <DndContext
        sensors={reordering ? all : mouseOnly}
        collisionDetection={collisions}
        modifiers={modifiers}
        // Lists change while a session is held over another folder, so the
        // rows are measured every frame rather than only when the drag starts.
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={event => {
          started.current = itemOf(event.active.data.current) ?? null
          furthest.current = 0
          const start = event.activatorEvent as PointerEvent | TouchEvent
          const startY = 'touches' in start ? start.touches[0]?.clientY ?? 0 : start.clientY
          // Measured here: dnd-kit has not measured the held item yet. The one grabbed,
          // not the first with its key: every machine can have a folder of that name.
          const node = (start.target as Element | null)?.closest(`[data-sortable-key="${window.CSS.escape(String(event.active.id))}"]`)
          const rect = node && layoutRect(node as HTMLElement)
          // It leaves from where it lies: the pixels that started the drag are not made up for.
          const slip = startY === undefined ? 0 : Math.max(-CLICK_SLIP, Math.min((pointerY ?? startY) - startY, CLICK_SLIP))
          // From the keyboard there is no pointer to follow.
          hold.current = rect && startY !== undefined ? {
            offset: startY + slip - rect.top, height: rect.height, startY: startY + slip, slip, list: node!.parentElement,
            y: pointerY ?? startY, slot: sortOf(event.active.data.current)?.index ?? 0,
          } : null
          setFollowing(hold.current !== null)
          setActive(started.current)
        }}
        // On every move, not only when the target changes: where the pointer
        // is within a folder decides where in it the session goes.
        onDragMove={event => {
          furthest.current = Math.max(furthest.current, Math.hypot(event.delta.x, event.delta.y))
          over(event)
        }}
        onDragOver={event => {
          over(event)
          const from = started.current
          const to = itemOf(event.over?.data.current)
          const group = !to ? null : to.type === 'chat' ? to.group : to.key
          const target = from?.type === 'chat' && group !== from.group ? group : null
          setTargetGroup(target)
          onTargetGroup(target)
        }}
        onDragEnd={end}
        onDragCancel={finish}
      >
        <div
          className="contents"
          onClickCapture={event => {
            if (!justDropped.current) return
            event.preventDefault()
            event.stopPropagation()
          }}
        >
          {children}
        </div>
        {/* A held session follows the pointer by itself (Sortable), as it can
            change list on the way. The overlay only serves hit testing, and
            stays invisible. A folder needs none. */}
        {active?.type !== 'project' && <DragOverlay dropAnimation={null} className="opacity-0">{active ? renderOverlay(active) : null}</DragOverlay>}
      </DndContext>
    </DndStateContext.Provider>
  )
}

/**
 * Puts a held item where it was grabbed, under the pointer: whatever slot a
 * session has, in whichever folder, and while the list scrolls. dnd-kit's own
 * transform comes a render late and wavers as it measures the moving item.
 */
function placeHeld(element: HTMLElement | null) {
  const list = (element?.parentElement?.closest('[data-sortable-key]')?.parentElement ?? hold.current?.list)?.getBoundingClientRect()
  if (!element || !list || !hold.current) return
  const top = Math.max(list.top, Math.min(hold.current.y - hold.current.offset, list.bottom - hold.current.height))
  element.style.transform = `translateY(${top - layoutRect(element).top}px)`
}

function useFollowPointer(held: boolean, attach: (element: HTMLElement | null) => void) {
  const node = useRef<HTMLDivElement | null>(null)
  // After every render: its slot may have moved.
  useLayoutEffect(() => { if (held) placeHeld(node.current) })
  useLayoutEffect(() => {
    if (!held) return
    const element = node.current
    const place = () => placeHeld(element)
    const move = (event: MouseEvent | TouchEvent) => {
      const y = pointerOf(event)
      if (hold.current && y !== undefined) hold.current.y = y
      place()
    }
    document.addEventListener('mousemove', move, true)
    document.addEventListener('touchmove', move, true)
    document.addEventListener('scroll', place, true)
    return () => {
      document.removeEventListener('mousemove', move, true)
      document.removeEventListener('touchmove', move, true)
      document.removeEventListener('scroll', place, true)
      if (element) element.style.transform = ''
    }
  }, [held])
  return useCallback((element: HTMLDivElement | null) => { node.current = element; attach(element) }, [attach])
}

export function SortableList({ id, items, children }: { id: string; items: string[]; children: ReactNode }) {
  // dnd-kit compares the list by reference, and a new array (one per render
  // of the sidebar) turns its slide animation off for that frame, so rows
  // jumped instead of sliding. Keep the same array while the ids match.
  const key = items.join('\n')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stable = useMemo(() => items, [key])
  return <SortableContext id={id} items={stable} strategy={verticalListSortingStrategy}>{children}</SortableContext>
}

export interface DragHandle {
  attributes: DraggableAttributes
  listeners: DraggableSyntheticListeners
  /** Attach to the element that starts the drag. */
  attach: (element: HTMLElement | null) => void
}

/**
 * A draggable row or project. With a mouse the whole element drags, unless
 * `handleOnly`; in touch reorder mode only the handle the child renders from
 * `handle` does.
 */
export function Sortable({ id, item, disabled = false, handleOnly = false, className, children }: {
  id: string
  item: DragItem
  disabled?: boolean
  /** Drag only from the handle, also with a mouse: a project, whose rows drag on their own. */
  handleOnly?: boolean
  className?: string
  children: (handle: DragHandle | null, dragging: boolean) => ReactNode
}) {
  const { reordering, following } = useSidebarDnd()
  const {
    setNodeRef: attachNode, setActivatorNodeRef: attach, attributes, listeners, transform, transition, isDragging, overIndex,
  } = useSortable({
    id, data: { item }, disabled,
    // The sidebar slides rows whose place in the layout changes itself (they
    // can move between lists, which dnd-kit cannot follow); dnd-kit doing it
    // too would move them twice.
    animateLayoutChanges: () => false,
  })
  // Held over something outside its list (a project header), the held item
  // stays in its slot rather than shifting back to where the drag started.
  const follows = isDragging && following
  const shift = follows || (isDragging && overIndex === -1) ? null : transform
  const attachBoth = useFollowPointer(follows, attachNode)
  const whole = !reordering && !disabled && !handleOnly
  // dnd-kit renders every Sortable at each step of a drag; what is in it is
  // drawn again only when it changes, or a long list would freeze as one starts.
  const handled = (reordering || handleOnly) && !disabled
  const content = useMemo(() => children(handled ? { attributes, listeners, attach } : null, isDragging),
    [children, handled, attributes, listeners, attach, isDragging])
  return (
    <div
      ref={attachBoth}
      data-sortable-key={id}
      data-following={follows || undefined}
      // The highlight covers the held rows only, not the gap below the last
      // one, so it is exactly as tall as the rows it holds.
      className={cn(className, isDragging && '[&_*]:cursor-grabbing!', isDragging && 'relative z-10 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:bottom-0.5 before:-z-10 before:rounded-xl before:bg-[var(--color-surface-raised,#1c1c1c)] before:shadow-lg before:ring-1 before:ring-inset before:ring-white/[0.08]')}
      style={{ transform: CSS.Translate.toString(shift), transition: follows ? undefined : transition }}
      {...(whole ? listeners : {})}
    >
      {content}
    </div>
  )
}
