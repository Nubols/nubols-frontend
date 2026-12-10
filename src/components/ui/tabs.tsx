import * as TabsPrimitive from '@radix-ui/react-tabs'
import { forwardRef, type ComponentPropsWithoutRef, type ComponentRef } from 'react'
import type { VariantProps } from 'class-variance-authority'
import { useEdgeFade } from '#nubols/hooks/useEdgeFade'
import { cn } from '#nubols/lib/utils'
import { tabsListVariants, tabsTriggerVariants } from './tabs-variants'

export function Tabs(props: ComponentPropsWithoutRef<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root {...props} />
}

export interface TabsListProps
  extends ComponentPropsWithoutRef<typeof TabsPrimitive.List>,
    VariantProps<typeof tabsListVariants> {}

export const TabsList = forwardRef<ComponentRef<typeof TabsPrimitive.List>, TabsListProps>(function TabsList(
  { className, variant, size, ...props },
  ref,
) {
  // A row too long for its space scrolls sideways without a scrollbar and
  // fades out at an edge with more tabs past it.
  const fade = useEdgeFade<HTMLDivElement>()
  return (
    <TabsPrimitive.List
      ref={element => {
        fade(element)
        if (typeof ref === 'function') ref(element)
        else if (ref) ref.current = element
      }}
      className={cn('nubols-tabs-list edge-fade scrollbar-none', tabsListVariants({ variant, size }), className)}
      {...props}
    />
  )
})

export const TabsTrigger = forwardRef<
  ComponentRef<typeof TabsPrimitive.Trigger>,
  ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(function TabsTrigger({ className, ...props }, ref) {
  return <TabsPrimitive.Trigger ref={ref} className={cn(tabsTriggerVariants(), className)} {...props} />
})

export const TabsContent = forwardRef<
  ComponentRef<typeof TabsPrimitive.Content>,
  ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(function TabsContent({ className, ...props }, ref) {
  return (
    <TabsPrimitive.Content
      ref={ref}
      className={cn('outline-none rounded-2xl focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color)] focus-visible:outline-offset-2', className)}
      {...props}
    />
  )
})
