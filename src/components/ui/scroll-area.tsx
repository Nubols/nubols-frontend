import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area'
import { forwardRef, type Ref, type ComponentPropsWithoutRef, type ComponentRef } from 'react'
import { cn } from '#nubols/lib/utils'
import { scrollAreaScrollbarClassName, scrollAreaThumbClassName } from './scroll-area-variants'

export interface ScrollAreaProps extends ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root> {
  scrollbarClassName?: string
  thumbClassName?: string
  viewportClassName?: string
  viewportRef?: Ref<HTMLDivElement>
}

export const ScrollArea = forwardRef<
  ComponentRef<typeof ScrollAreaPrimitive.Root>,
  ScrollAreaProps
>(function ScrollArea({
  className,
  children,
  scrollbarClassName,
  thumbClassName,
  viewportClassName,
  viewportRef,
  ...props
}, ref) {
  return (
    <ScrollAreaPrimitive.Root
      ref={ref}
      className={cn('relative overflow-hidden', className)}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport
        ref={viewportRef}
        data-scroll-viewport
        className={cn('h-full w-full rounded-[inherit]', viewportClassName)}
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollAreaPrimitive.Scrollbar
        orientation="vertical"
        className={cn(scrollAreaScrollbarClassName, scrollbarClassName)}
      >
        <ScrollAreaPrimitive.Thumb className={cn(scrollAreaThumbClassName, thumbClassName)} />
      </ScrollAreaPrimitive.Scrollbar>
    </ScrollAreaPrimitive.Root>
  )
})
