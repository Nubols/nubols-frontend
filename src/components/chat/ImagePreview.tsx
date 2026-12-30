import { keepOpenForWindow } from '#nubols/lib/windowChrome'
import * as Dialog from '@radix-ui/react-dialog'
import { pinchZoom } from '#nubols/lib/pinchZoom'
import { MODAL_BACKDROP } from '#nubols/lib/renderer'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'

/** The visible area: with a phone keyboard open the layout viewport is larger than what shows. */
function currentViewport() {
  const visual = window.visualViewport
  return { width: visual?.width ?? window.innerWidth, height: visual?.height ?? window.innerHeight, pixelRatio: window.devicePixelRatio || 1 }
}

/** Shared image viewer for sent messages, the composer and the inline editor. */
export function ImagePreview({ src, label, className, onError, filePath }: {
  src: string; label: string; className: string; onError?: () => void
  /** The workspace file it shows, for the file menu. */
  filePath?: string
}) {
  const [open, setOpen] = useState(false)
  const [size, setSize] = useState({ width: 1, height: 1 })
  const [viewport, setViewport] = useState({ width: 0, height: 0, pixelRatio: 1 })
  const thumbnail = useRef<HTMLButtonElement>(null)
  const [origin, setOrigin] = useState({ x: 0, y: 0, width: 1, height: 1, borderRadius: 0 })
  const reducedMotion = useReducedMotion()
  const measureOrigin = () => {
    const element = thumbnail.current
    if (!element) return
    const rect = element.getBoundingClientRect()
    setOrigin({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width, height: rect.height, borderRadius: Number.parseFloat(getComputedStyle(element).borderRadius) || 0 })
  }
  useEffect(() => {
    if (!open) return
    // Opening from the composer closes the phone keyboard: the viewport grows
    // and the thumbnail moves after the click. Follow both, so the image fills
    // the final screen and closes back into the thumbnail where it now is.
    const resize = () => { setViewport(currentViewport()); measureOrigin() }
    resize()
    window.addEventListener('resize', resize)
    window.visualViewport?.addEventListener('resize', resize)
    return () => { window.removeEventListener('resize', resize); window.visualViewport?.removeEventListener('resize', resize) }
  }, [open])
  const scale = Math.min(1, Math.max(1, viewport.width - 48) / size.width, Math.max(1, viewport.height - 48) / size.height)
  const transition = { duration: reducedMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] as const }
  const width = size.width * scale
  const height = size.height * scale
  const [shown, setShown] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    if (!open || !shown) return
    // Up to four times, or until each of its pixels covers two of the page's.
    return pinchZoom(shown, { width, height }, { width: viewport.width, height: viewport.height }, Math.max(4, 2 / scale), !reducedMotion)
  }, [open, shown, width, height, scale, viewport.width, viewport.height, reducedMotion])
  const snap = (value: number) => Math.round(value * viewport.pixelRatio) / viewport.pixelRatio
  const collapsed = { left: origin.x - origin.width / 2, top: origin.y - origin.height / 2, width: origin.width, height: origin.height, borderRadius: origin.borderRadius }
  // Percentage centering puts odd-sized images on half pixels. Animate the
  // actual edges instead and settle on physical pixels, including at HiDPI.
  const expanded = { left: snap((viewport.width - width) / 2), top: snap((viewport.height - height) / 2), width, height, borderRadius: 0 }
  return <Dialog.Root open={open} onOpenChange={value => {
    if (value) setViewport(currentViewport())
    measureOrigin()
    setOpen(value)
  }}>
    <Dialog.Trigger asChild>
      <button ref={thumbnail} type="button" data-file-path={filePath} aria-label={`Expand ${label}`} className={`${className} block cursor-zoom-in overflow-hidden focus-visible:outline-2 focus-visible:outline-[var(--color-text-primary)]`}>
        <img data-image-preview="" src={src} alt={label} onError={onError} onLoad={event => {
          setSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
        }} className="size-full object-cover" />
      </button>
    </Dialog.Trigger>
    <Dialog.Portal forceMount>
      <AnimatePresence>
        {open && <>
          <Dialog.Overlay forceMount asChild>
            <motion.div data-image-preview-backdrop className={`fixed inset-0 z-[110] touch-none ${MODAL_BACKDROP}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} onClick={() => setOpen(false)} />
          </Dialog.Overlay>
          <Dialog.Content forceMount asChild aria-describedby={undefined} onInteractOutside={keepOpenForWindow}>
            <motion.div className="fixed z-[120] touch-none overflow-hidden outline-none" initial={reducedMotion ? expanded : collapsed} animate={expanded} exit={reducedMotion ? { opacity: 0 } : collapsed} transition={transition}>
              <Dialog.Title className="sr-only">{label}</Dialog.Title>
              <img ref={setShown} data-image-preview="" data-file-path={filePath} src={src} alt={label} className="size-full object-cover" />
            </motion.div>
          </Dialog.Content>
        </>}
      </AnimatePresence>
    </Dialog.Portal>
  </Dialog.Root>
}
