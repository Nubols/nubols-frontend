import * as React from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { cn } from '#nubols/lib/utils'
import { floatingSurfaceVariants } from './floating-variants'
import { revealSelectedOption } from './selection'

function Popover(props: React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root {...props} />
}

const PopoverTrigger = React.forwardRef<
  React.ComponentRef<typeof PopoverPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Trigger>
>(function PopoverTrigger(props, ref) {
  return <PopoverPrimitive.Trigger ref={ref} {...props} />
})

const PopoverAnchor = React.forwardRef<
  React.ComponentRef<typeof PopoverPrimitive.Anchor>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Anchor>
>(function PopoverAnchor(props, ref) {
  return <PopoverPrimitive.Anchor ref={ref} {...props} />
})

const PopoverContent = React.forwardRef<
  React.ComponentRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = 'start', sideOffset = 6, ...props }, ref) => {
  // Runs when the content mounts, that is, each time the popup opens.
  const attach = React.useCallback((node: React.ComponentRef<typeof PopoverPrimitive.Content> | null) => {
    if (node) revealSelectedOption(node)
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }, [ref])
  return <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={attach}
      align={align}
      sideOffset={sideOffset}
      className={cn(floatingSurfaceVariants({ kind: 'popover' }), className)}
      {...props}
    />
  </PopoverPrimitive.Portal>
})
PopoverContent.displayName = PopoverPrimitive.Content.displayName

export { Popover, PopoverTrigger, PopoverAnchor, PopoverContent }
