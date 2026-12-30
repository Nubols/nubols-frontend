import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { cn } from '#nubols/lib/utils'

/** One line cut at its start, fading in there, when it does not fit: the end of a folder path tells more. */
export function CutStart({ className, children }: { className?: string; children: ReactNode }) {
  const room = useRef<HTMLSpanElement>(null), text = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const measure = () => room.current?.toggleAttribute('data-cut', text.current!.getBoundingClientRect().width > room.current.getBoundingClientRect().width + 0.5)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(room.current!)
    observer.observe(text.current!)
    return () => observer.disconnect()
  }, [])
  return <span ref={room} className={cn('cut-start flex min-w-0 justify-end overflow-hidden whitespace-nowrap', className)}><span ref={text} className="shrink-0">{children}</span></span>
}
