import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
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
  type DraggableAttributes,
  type DraggableSyntheticListeners,
} from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from '#nubols/lib/utils'

/**
 * Sidebar drag and drop. With a mouse, sessions and project headers drag
 * directly (a few pixels of movement starts a drag, so clicks still work).
 * Touch screens reorder only in reorder mode, from each row's handle, since
 * holding a row opens its menu there.
 */

export type DragItem =
  | { type: 'chat'; name: string; group: string }
  | { type: 'project'; key: string }


interface DndState {
  /** Touch reorder mode: rows drag from their handles only. */
  reordering: boolean
  /** The project a session is being dragged over, from another project. */
  targetGroup: string | null
}
const DndStateContext = createContext<DndState>({ reordering: false, targetGroup: null })
const useSidebarDnd = () => useContext(DndStateContext)

const itemOf = (data: unknown) => (data as { item?: DragItem } | undefined)?.item

type SortData = { sortable?: { containerId: string; index: number } } | undefined
const sortOf = (data: unknown) => (data as SortData)?.sortable

/**
 * In its own list a session swaps with a family (a session and its
 * subagents) only once the pointer reaches that family's parent row, moving
 * up, or its last row, moving down; passing over the subagents between does
 * nothing. Rects are where the families sat when the drag started.
 */
const ownListCollision: CollisionDetection = args => {
  const from = sortOf(args.active.data.current)
  const pointer = args.pointerCoordinates
  if (!from || !pointer) return []
  const list = args.droppableContainers.flatMap(container => {
    const sort = sortOf(container.data.current)
    const rect = args.droppableRects.get(container.id)
    return sort && rect && sort.containerId === from.containerId ? [{ container, index: sort.index, rect }] : []
  })
  if (list.length === 0) return []
  const top = Math.min(...list.map(item => item.rect.top))
  const bottom = Math.max(...list.map(item => item.rect.bottom))
  const sidebar = list[0].rect
  if (pointer.y < top - 8 || pointer.y > bottom + 8 || pointer.x < sidebar.left || pointer.x > sidebar.right) return []
  let target = from.index
  for (const { container, index, rect } of list) {
    const row = container.node.current?.querySelector('.session-row')?.getBoundingClientRect().height ?? 36
    if (index < from.index && pointer.y < rect.top + row / 2) target = Math.min(target, index)
    if (index > from.index && pointer.y > rect.bottom - row / 2) target = Math.max(target, index)
  }
  const hit = list.find(item => item.index === target)
  return hit ? [{ id: hit.container.id, data: { droppableContainer: hit.container, value: 0 } }] : []
}

/** Sessions land as above in their own list, else on the session under the
 *  pointer, else on that project. Projects only reorder among projects. */
const collisions: CollisionDetection = args => {
  const type = itemOf(args.active.data.current)?.type
  const ofType = (kind: DragItem['type']) => args.droppableContainers.filter(container => itemOf(container.data.current)?.type === kind)
  if (type === 'project') return closestCenter({ ...args, droppableContainers: ofType('project') })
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
  onOver?: (active: DragItem | null, over: DragItem | null, lowerHalf?: boolean) => void
  renderOverlay: (item: DragItem) => ReactNode
  children: ReactNode
}) {
  const [active, setActive] = useState<DragItem | null>(null)
  const [targetGroup, setTargetGroup] = useState<string | null>(null)
  const justDropped = useRef(false)
  const started = useRef<DragItem | null>(null)
  const mouse = useSensor(MouseSensor, { activationConstraint: { distance: 6 } })
  const touch = useSensor(TouchSensor, { activationConstraint: { distance: 4 } })
  const keyboard = useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  const all = useSensors(mouse, touch, keyboard)
  const mouseOnly = useSensors(mouse)
  const finish = () => {
    setActive(null)
    setTargetGroup(null)
    onTargetGroup(null)
    onOver?.(null, null)
    // The mouseup that ends a drag also clicks the row under it.
    justDropped.current = true
    window.setTimeout(() => { justDropped.current = false }, 0)
  }
  const end = (event: DragEndEvent) => {
    const from = started.current
    const to = itemOf(event.over?.data.current)
    finish()
    if (!from || !to) return
    const fromSort = (event.active.data.current as { sortable?: { containerId: string; index: number } }).sortable
    const toSort = (event.over?.data.current as { sortable?: { containerId: string; index: number } } | undefined)?.sortable
    const sameList = fromSort && toSort && fromSort.containerId === toSort.containerId
      ? { from: fromSort.index, to: toSort.index }
      : null
    onDrop({ active: from, over: to, sameList })
  }
  if (!enabled) return <DndStateContext.Provider value={{ reordering: false, targetGroup: null }}>{children}</DndStateContext.Provider>
  return (
    <DndStateContext.Provider value={{ reordering, targetGroup }}>
      <DndContext
        sensors={reordering ? all : mouseOnly}
        collisionDetection={collisions}
        onDragStart={event => {
          started.current = itemOf(event.active.data.current) ?? null
          setActive(started.current)
        }}
        onDragOver={event => {
          const from = started.current
          const to = itemOf(event.over?.data.current)
          const start = event.activatorEvent as PointerEvent | TouchEvent
          const startY = 'touches' in start ? start.touches[0]?.clientY ?? 0 : start.clientY
          const rect = event.over?.rect
          onOver?.(from, to ?? null, rect ? startY + event.delta.y > rect.top + rect.height / 2 : false)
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
        {/* The held item itself moves into the slot it would drop into (the
            list makes room), so it snaps from slot to slot. The overlay only
            tracks the pointer, for hit testing, and stays invisible. */}
        <DragOverlay dropAnimation={null} className="opacity-0">{active ? renderOverlay(active) : null}</DragOverlay>
      </DndContext>
    </DndStateContext.Provider>
  )
}

export function SortableList({ id, items, children }: { id: string; items: string[]; children: ReactNode }) {
  return <SortableContext id={id} items={items} strategy={verticalListSortingStrategy}>{children}</SortableContext>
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
  const { reordering } = useSidebarDnd()
  const {
    setNodeRef: attachNode, setActivatorNodeRef: attach, attributes, listeners, transform, transition, isDragging, overIndex,
  } = useSortable({ id, data: { item }, disabled })
  // Held over something outside its list (a project header), the held item
  // stays in its slot rather than shifting back to where the drag started.
  const shift = isDragging && overIndex === -1 ? null : transform
  const whole = !reordering && !disabled && !handleOnly
  return (
    <div
      ref={attachNode}
      className={cn(className, isDragging && 'relative z-10 rounded-xl bg-[var(--color-surface-raised,#1c1c1c)] shadow-lg ring-1 ring-white/[0.08]')}
      style={{ transform: CSS.Translate.toString(shift), transition }}
      {...(whole ? listeners : {})}
    >
      {children((reordering || handleOnly) && !disabled ? { attributes, listeners, attach } : null, isDragging)}
    </div>
  )
}
