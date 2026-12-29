import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { forwardRef, type ComponentPropsWithoutRef, type ComponentRef } from 'react'
import { cn } from '#nubols/lib/utils'
import { floatingSurfaceVariants } from './floating-variants'

export function TooltipProvider(props: ComponentPropsWithoutRef<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider {...props} />
}

export function Tooltip(props: ComponentPropsWithoutRef<typeof TooltipPrimitive.Root>) {
  return <TooltipPrimitive.Root {...props} />
}

export const TooltipTrigger = forwardRef<
  ComponentRef<typeof TooltipPrimitive.Trigger>,
  ComponentPropsWithoutRef<typeof TooltipPrimitive.Trigger>
>(function TooltipTrigger({ onFocus, ...props }, ref) {
  return <TooltipPrimitive.Trigger ref={ref} {...props} onFocus={event => {
    onFocus?.(event)
    // A popup closed with the mouse gives the focus back to its button. Only
    // focus moved with the keyboard shows the tooltip.
    if (!event.currentTarget.matches(':focus-visible')) event.preventDefault()
  }} />
})

export const TooltipContent = forwardRef<
  ComponentRef<typeof TooltipPrimitive.Content>,
  ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(function TooltipContent({ className, sideOffset = 6, ...props }, ref) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        ref={ref}
        sideOffset={sideOffset}
        className={cn(floatingSurfaceVariants({ kind: 'tooltip' }), 'in-data-dragging:hidden', className)}
        {...props}
      />
    </TooltipPrimitive.Portal>
  )
})
