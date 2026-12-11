import { MotionConfig } from 'framer-motion'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '#nubols/lib/utils'

/**
 * A loading view drawn from the real one.
 *
 * Render the view itself with placeholder data inside `<Skeleton>`: its text
 * and icons are hidden and every text line, icon and image is drawn as a bar
 * at the exact place the real one would take. Surfaces, borders and spacing
 * stay as they are, so the skeleton has the view's layout by construction and
 * follows it when the view changes. The content is inert and hidden from
 * assistive technology; a status announces `label` instead.
 *
 *   loading
 *     ? <Skeleton label="Loading sessions"><SessionList chats={PLACEHOLDER_CHATS} /></Skeleton>
 *     : <SessionList chats={chats} />
 *
 * The skeleton adds no box of its own (`display: contents`), so the parent
 * lays its children out exactly as it lays out the real ones. Pass
 * `className` or `style` to wrap it in a box instead. Mark an element
 * `data-skeleton-block` to draw it as one block (a chart, a code area), or
 * `data-skeleton-skip` to leave it out.
 */
export function Skeleton({ children, label = 'Loading', className, style }: {
  children: ReactNode
  label?: string
  className?: string
  style?: CSSProperties
}) {
  // A skeleton inside another skeleton draws nothing itself: the outer one
  // already draws every line.
  const nested = useContext(InsideSkeleton)
  const rootRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<HTMLSpanElement>(null)
  const [bones, setBones] = useState<Bone[]>([])
  const [layerLeft, setLayerLeft] = useState(0)

  const measure = useCallback(() => {
    const root = rootRef.current
    const layer = layerRef.current
    if (!root || !layer) return
    const measured = next(root, layer)
    setBones(current => sameBones(current, measured) ? current : measured)
    setLayerLeft(Math.round(layer.getBoundingClientRect().left))
  }, [])

  useLayoutEffect(() => {
    if (nested) return
    const root = rootRef.current
    if (!root) return
    const releaseScroller = layerRef.current ? holdScroller(root, layerRef.current) : () => {}
    measure()
    let frame = window.requestAnimationFrame(measure)
    const schedule = () => { window.cancelAnimationFrame(frame); frame = window.requestAnimationFrame(measure) }
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    for (const element of root.querySelectorAll('*')) if (element instanceof HTMLElement) resize?.observe(element)
    if (layerRef.current?.offsetParent) resize?.observe(layerRef.current.offsetParent)
    // Bars sit in the nearest positioned ancestor; a scroll container in
    // between moves the content without it.
    window.addEventListener('scroll', schedule, { capture: true, passive: true })
    void document.fonts?.ready.then(schedule)
    const leaveShine = layerRef.current ? joinShine(layerRef.current) : () => {}
    // Rows that fade in on mount are measured again once they are visible.
    const settles = [150, 400, 800].map(delay => window.setTimeout(schedule, delay))
    return () => {
      window.cancelAnimationFrame(frame)
      resize?.disconnect()
      window.removeEventListener('scroll', schedule, { capture: true })
      settles.forEach(window.clearTimeout)
      leaveShine()
      releaseScroller()
    }
  }, [measure, nested])

  if (nested) return className || style ? <div className={className} style={style}>{children}</div> : <>{children}</>
  const skeleton = (
    <>
      <span role="status" aria-busy="true" className="sr-only">{label}</span>
      <div ref={rootRef} data-skeleton="" inert aria-hidden="true" className="contents">
        <InsideSkeleton.Provider value>
          <MotionConfig reducedMotion="always">{children}</MotionConfig>
        </InsideSkeleton.Provider>
        <span ref={layerRef} aria-hidden="true" className="skeleton-bones pointer-events-none absolute left-0 top-0 z-[2] m-0 block h-0 w-0 overflow-visible p-0">
          {bones.map((bone, index) => (
            <span key={index} className="skeleton-bone" style={{ left: bone.x, top: bone.y, width: bone.width, height: bone.height, borderRadius: bone.radius, '--bone-x': `${bone.x + layerLeft}px` } as CSSProperties} />
          ))}
        </span>
      </div>
    </>
  )
  return className || style ? <div className={cn('relative', className)} style={style}>{skeleton}</div> : skeleton
}

/**
 * `children` as they are, or as a skeleton while `loading`. With `delayMs`,
 * the first stretch of loading keeps the space empty (the layout stays), so a
 * quick load never flashes placeholders that the content then replaces.
 */
export function SkeletonWhen({ loading, delayMs = 0, children, ...props }: Parameters<typeof Skeleton>[0] & { loading: boolean; delayMs?: number }) {
  const [waited, setWaited] = useState(delayMs <= 0)
  useEffect(() => {
    if (!loading || delayMs <= 0) return
    const timer = window.setTimeout(() => setWaited(true), delayMs)
    return () => window.clearTimeout(timer)
  }, [loading, delayMs])
  if (!loading) return <>{children}</>
  if (!waited) return <div aria-busy="true" className="invisible">{children}</div>
  return <Skeleton {...props}>{children}</Skeleton>
}

const InsideSkeleton = createContext(false)

/**
 * Bars are positioned in the nearest positioned ancestor. When a scroll area
 * sits between that ancestor and the view, the browser scrolls the view but
 * not the bars, and the bars catch up a frame later. While a skeleton is
 * shown, its nearest scroll area becomes the bars' container
 * (`data-skeleton-scroller` sets `position: relative`), so they scroll with
 * the view.
 */
const heldScrollers = new Map<HTMLElement, number>()
const SCROLLS = /(auto|scroll|overlay)/
function holdScroller(root: HTMLElement, layer: HTMLElement) {
  const container = layer.offsetParent
  let scroller: HTMLElement | null = null
  for (let element = root.parentElement; element && element !== container && element !== document.body; element = element.parentElement) {
    const style = getComputedStyle(element)
    if (SCROLLS.test(style.overflowY) || SCROLLS.test(style.overflowX)) { scroller = element; break }
  }
  if (!scroller || getComputedStyle(scroller).position !== 'static' && !heldScrollers.has(scroller)) return () => {}
  const held = scroller
  heldScrollers.set(held, (heldScrollers.get(held) ?? 0) + 1)
  held.setAttribute('data-skeleton-scroller', '')
  return () => {
    const count = (heldScrollers.get(held) ?? 1) - 1
    if (count > 0) { heldScrollers.set(held, count); return }
    heldScrollers.delete(held)
    held.removeAttribute('data-skeleton-scroller')
  }
}

interface Bone { x: number; y: number; width: number; height: number; radius: number }

/**
 * The shimmer's clock, shared by every skeleton: a highlight 40vw wide
 * crosses the screen from left to right, then rests. Each frame sets its
 * position on every skeleton's layer, so all of them stay in step however
 * their containers move or transform. Off with reduced motion.
 */
const SHINE_SWEEP_MS = 1500
const SHINE_REST_MS = 500
const shineLayers = new Set<HTMLElement>()
let shineFrame: number | null = null
function shine() {
  const width = window.innerWidth
  const band = width * 0.4
  const cycle = performance.now() % (SHINE_SWEEP_MS + SHINE_REST_MS)
  const t = Math.min(1, cycle / SHINE_SWEEP_MS)
  const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
  // The band's centre runs from just off the left edge to just off the right.
  const centre = -band / 2 + eased * (width + band)
  for (const layer of shineLayers) layer.style.setProperty('--skeleton-shine', `${centre - band / 2}px`)
  shineFrame = shineLayers.size ? window.requestAnimationFrame(shine) : null
}
function joinShine(layer: HTMLElement) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return () => {}
  shineLayers.add(layer)
  shineFrame ??= window.requestAnimationFrame(shine)
  return () => { shineLayers.delete(layer) }
}

const BLOCKS = 'svg, img, video, canvas, [role=meter], [role=progressbar], [data-skeleton-block]'

/** The bars for a skeleton's content, relative to the layer that draws them. */
function next(root: HTMLElement, layer: HTMLElement): Bone[] {
  const origin = layer.getBoundingClientRect()
  const bones: Bone[] = []
  // Content clipped by a scroll area or a truncated line is clipped in its
  // bar too. Ancestors from the layer's own container up clip the layer itself.
  const container = layer.offsetParent
  const clips = new Map<Element, DOMRect | null>()
  const clipOf = (element: Element | null): DOMRect | null => {
    if (!element || element === container || element === document.body) return null
    if (clips.has(element)) return clips.get(element)!
    const style = getComputedStyle(element)
    const own = style.overflowX !== 'visible' || style.overflowY !== 'visible' ? element.getBoundingClientRect() : null
    const outer = clipOf(element.parentElement)
    const result = own && outer ? intersect(own, outer) : own ?? outer
    clips.set(element, result)
    return result
  }
  const push = (element: Element, rect: DOMRect | { left: number; top: number; width: number; height: number }, radius: (height: number) => number) => {
    const clip = clipOf(element)
    const box = clip ? intersect(rect, clip) : rect
    if (box.width < 1 || box.height < 1) return null
    const bone = { x: box.left - origin.left, y: box.top - origin.top, width: box.width, height: box.height, radius: radius(box.height) }
    return bone
  }
  // What the real view would not show (hover-only controls, collapsed
  // content) gets no bar either.
  const hidden = new Map<Element, boolean>()
  const isHidden = (element: Element | null): boolean => {
    if (!element || element === root) return false
    const known = hidden.get(element)
    if (known !== undefined) return known
    const style = getComputedStyle(element)
    const result = style.visibility === 'hidden' || style.display === 'none' ||
      (Number.parseFloat(style.opacity) === 0 && !element.matches(BLOCKS)) || isHidden(element.parentElement)
    hidden.set(element, result)
    return result
  }
  const blocks = new Set<Element>()
  for (const element of root.querySelectorAll(BLOCKS)) {
    if (element.parentElement?.closest(`${BLOCKS}, [data-skeleton-skip]`) || element.closest('[data-skeleton-skip]')) continue
    blocks.add(element)
    if (isHidden(element)) continue
    const rect = element.getBoundingClientRect()
    const small = rect.width <= 24 && rect.height <= 24
    const bone = push(element.parentElement ?? element, rect, height => height <= 8 ? height / 2 : small ? 4 : 8)
    if (bone) bones.push(bone)
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue
    const parent = node.parentElement
    if (!parent || parent.closest('.sr-only, [data-skeleton-skip]') || [...blocks].some(block => block.contains(parent)) || isHidden(parent)) continue
    range.selectNodeContents(node)
    const lineHeight = Number.parseFloat(getComputedStyle(parent).fontSize) || 14
    for (const rect of range.getClientRects()) {
      if (rect.width < 2 || rect.height < 1) continue
      // A bar the height of the glyphs, centred on the line.
      const height = Math.max(6, Math.round(lineHeight * 0.72))
      const bone = push(parent, { left: rect.left, top: rect.top + (rect.height - height) / 2, width: rect.width, height }, value => value / 2)
      if (!bone) continue
      // Words split across elements on one line ("Worked for 0m 6s") read as one bar.
      const last = bones[bones.length - 1]
      const centre = (b: Bone) => b.y + b.height / 2
      if (last && last.radius === last.height / 2 && Math.abs(centre(last) - centre(bone)) < 4 &&
          bone.x - (last.x + last.width) < 8 && last.x - (bone.x + bone.width) < 8) {
        const left = Math.min(last.x, bone.x), right = Math.max(last.x + last.width, bone.x + bone.width)
        const height = Math.max(last.height, bone.height), y = centre(last) - height / 2
        Object.assign(last, { x: left, width: right - left, height, y, radius: height / 2 })
        continue
      }
      bones.push(bone)
    }
  }
  return alignWithIcons(bones)
}

/**
 * A text line's box sits a little lower than the icons it is centred with;
 * a bar next to an icon on the same row takes the icon's centre.
 */
function alignWithIcons(bones: Bone[]): Bone[] {
  const icons = bones.filter(bone => bone.radius === 4)
  for (const bone of bones) {
    if (bone.radius !== bone.height / 2) continue
    const centre = bone.y + bone.height / 2
    const icon = icons.find(icon => centre > icon.y && centre < icon.y + icon.height &&
      Math.min(Math.abs(icon.x + icon.width - bone.x), Math.abs(bone.x + bone.width - icon.x)) < 16)
    if (icon) bone.y = icon.y + icon.height / 2 - bone.height / 2
  }
  return bones
}

function intersect(a: { left: number; top: number; width: number; height: number }, b: DOMRect) {
  const left = Math.max(a.left, b.left), top = Math.max(a.top, b.top)
  const right = Math.min(a.left + a.width, b.right), bottom = Math.min(a.top + a.height, b.bottom)
  return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top))
}

function sameBones(left: Bone[], right: Bone[]): boolean {
  return left.length === right.length && left.every((bone, index) => {
    const other = right[index]
    return Math.abs(bone.x - other.x) < 0.5 && Math.abs(bone.y - other.y) < 0.5 && Math.abs(bone.width - other.width) < 0.5 && Math.abs(bone.height - other.height) < 0.5
  })
}
