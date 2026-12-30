import { startTransition, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { AnimatePresence, usePresence, useReducedMotion } from 'framer-motion'
import { SidebarDrawerContext } from '#nubols/hooks/sidebarDrawer'
import { pageSlide, type PageSlide } from '#nubols/lib/pageSlide'
import { ClockFade } from './clock-fade'
import { ConfirmMessage } from './confirm-popover'
import { ContentContainer, PageHeader } from './layout'
import { Popover, PopoverAnchor, PopoverContent } from './popover'

interface PhonePageProps {
  title: ReactNode
  /** What the arrow says, as "Back to agents". */
  backLabel: string
  /** The list it was opened from, which moves a little aside. */
  under: RefObject<HTMLElement | null>
  /** Going back would lose something: it asks first. */
  unsaved: boolean
  onBack: () => void
  /** What stays in place over the page, as its Save. */
  overlay?: ReactNode
  className?: string
  /** The room its end leaves for what floats over it, in px. */
  bottom?: number
  children: ReactNode
}

/**
 * On phones, what opens from a list: a page of its own that comes from the
 * right over the list, as a section of Settings does. The sidebar's button
 * becomes an arrow back, and a swipe to the right goes back too.
 */
export function PhonePage({ open, ...page }: PhonePageProps & { open: boolean }) {
  // On its way out it stays as it was, whatever the list has already cleared.
  return <AnimatePresence>{open && <OpenPage key="page" {...page} />}</AnimatePresence>
}

function OpenPage({ title, backLabel, under, unsaved, onBack, overlay, className, bottom, children }: PhonePageProps) {
  const page = useRef<HTMLDivElement>(null)
  const { setBack } = useContext(SidebarDrawerContext)
  const reduceMotion = useReducedMotion() ?? false
  const [present, remove] = usePresence()
  const [asking, setAsking] = useState(false)
  const slide = useRef<PageSlide | null>(null)
  const latest = useRef({ unsaved, onBack })
  useLayoutEffect(() => { latest.current = { unsaved, onBack } })

  useLayoutEffect(() => {
    const element = page.current!, moving = pageSlide(element, under.current, reduceMotion)
    slide.current = moving
    moving.place(0, false)
    void element.offsetWidth // it starts from there
    moving.place(1, true)
    return () => moving.destroy()
  }, [reduceMotion, under])

  useLayoutEffect(() => {
    if (!present) return
    const mayLeave = () => {
      if (latest.current.unsaved) setAsking(true)
      return !latest.current.unsaved
    }
    const width = () => page.current!.clientWidth
    setBack({
      label: backLabel,
      go: () => { if (mayLeave()) latest.current.onBack() },
      drawer: {
        isOpen: () => false, width, move: shown => slide.current?.place(1 - shown / width(), false),
        settle: (back, speed) => {
          const leaves = back && mayLeave()
          slide.current?.place(leaves ? 0 : 1, back && !leaves ? 0 : speed)
          // It moves at once; React draws the change a little later.
          if (leaves) startTransition(() => latest.current.onBack())
        },
      },
    })
    return () => setBack(null)
  }, [present, backLabel, setBack])

  useEffect(() => present ? undefined : slide.current?.leave(() => remove?.()), [present, remove])

  return (
    <div ref={page} inert={!present}
      className="absolute inset-0 z-[12] overflow-hidden bg-[var(--color-surface-page)] data-moving:rounded-l-(--screen-corner) data-moving:shadow-[0_0_0_1px_var(--color-border-default)] data-moving:will-change-transform">
      <div className="caption-scroll-viewport h-full overflow-x-hidden overflow-y-auto overscroll-contain">
        <ContentContainer gutter="workspace" spacing="page" width="workspace" className={className} style={bottom === undefined ? undefined : { paddingBottom: bottom }}>
          <PageHeader title={title} />
          {children}
        </ContentContainer>
      </div>
      <ClockFade strong />
      {overlay}
      <Popover open={asking} onOpenChange={setAsking}>
        <PopoverAnchor asChild><span aria-hidden="true" className="pointer-events-none absolute left-4 top-(--page-top) size-(--page-button)" /></PopoverAnchor>
        <PopoverContent side="bottom" align="start" className="w-56 min-w-0 p-0">
          <ConfirmMessage title="Discard changes?" confirmLabel="Discard" onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); onBack() }}>What you wrote here isn’t saved.</ConfirmMessage>
        </PopoverContent>
      </Popover>
    </div>
  )
}
