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
  type Modifier,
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

/** Sessions land on the session under the pointer, else on that project.
 *  Projects only reorder among projects. */
const collisions: CollisionDetection = args => {
  const type = itemOf(args.active.data.current)?.type
  const ofType = (kind: DragItem['type']) => args.droppableContainers.filter(container => itemOf(container.data.current)?.type === kind)
  if (type === 'project') return closestCenter({ ...args, droppableContainers: ofType('project') })
  const within = pointerWithin(args)
  const typeOf = (id: string | number) => itemOf(args.droppableContainers.find(container => container.id === id)?.data.current)?.type
  const chats = within.filter(collision => typeOf(collision.id) === 'chat')
  if (chats.length) return chats
  const projects = within.filter(collision => typeOf(collision.id) === 'project')
  if (projects.length) return projects
  return closestCenter({ ...args, droppableContainers: ofType('chat') })
}

type SortData = { sortable?: { containerId: string; index: number } } | undefined

/**
 * The held item snaps to the slot it would drop into rather than following
 * the pointer. Rects are where items sat when the drag started: in its own
 * list it takes the hovered item's place (the others shift around it), and
 * elsewhere it goes just before the hovered item or onto the project header.
 */
const snapToSlot: Modifier = ({ transform, active, activeNodeRect, over }) => {
  if (!active || !activeNodeRect) return transform
  if (!over || over.id === active.id) return { ...transform, x: 0, y: 0 }
  const from = (active.data.current as SortData)?.sortable
  const to = (over.data.current as SortData)?.sortable
  const sameList = from && to && from.containerId === to.containerId
  const top = sameList && to.index > from.index
    ? over.rect.top + over.rect.height - activeNodeRect.height
    : over.rect.top
  return { ...transform, x: 0, y: top - activeNodeRect.top }
}

export interface DropResult {
  active: DragItem
  over: DragItem
  /** Index of the dragged and target items when both are in one list. */
  sameList: { from: number; to: number } | null
}

export function SidebarDnd({ enabled, reordering, onDrop, onTargetGroup, renderOverlay, children }: {
  enabled: boolean
  reordering: boolean
  onDrop: (drop: DropResult) => void
  /** The project a session is dragged over, from another project; null when none. */
  onTargetGroup: (group: string | null) => void
  renderOverlay: (item: DragItem) => ReactNode
  children: ReactNode
}) {
  const [active, setActive] = useState<DragItem | null>(null)
  const [targetGroup, setTargetGroup] = useState<string | null>(null)
  const justDropped = useRef(false)
  const mouse = useSensor(MouseSensor, { activationConstraint: { distance: 6 } })
  const touch = useSensor(TouchSensor, { activationConstraint: { distance: 4 } })
  const keyboard = useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  const all = useSensors(mouse, touch, keyboard)
  const mouseOnly = useSensors(mouse)
  const finish = () => {
    setActive(null)
    setTargetGroup(null)
    onTargetGroup(null)
    // The mouseup that ends a drag also clicks the row under it.
    justDropped.current = true
    window.setTimeout(() => { justDropped.current = false }, 0)
  }
  const end = (event: DragEndEvent) => {
    const from = itemOf(event.active.data.current)
    const to = itemOf(event.over?.data.current)
    finish()
    if (!from || !to || event.active.id === event.over?.id) return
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
        onDragStart={event => setActive(itemOf(event.active.data.current) ?? null)}
        onDragOver={event => {
          const from = itemOf(event.active.data.current)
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
        <DragOverlay dropAnimation={null} modifiers={[snapToSlot]}>{active ? renderOverlay(active) : null}</DragOverlay>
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
    setNodeRef: attachNode, setActivatorNodeRef: attach, attributes, listeners, transform, transition, isDragging,
  } = useSortable({ id, data: { item }, disabled })
  const whole = !reordering && !disabled && !handleOnly
  return (
    <div
      ref={attachNode}
      className={cn(className, isDragging && 'opacity-40')}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...(whole ? listeners : {})}
    >
      {children((reordering || handleOnly) && !disabled ? { attributes, listeners, attach } : null, isDragging)}
    </div>
  )
}
