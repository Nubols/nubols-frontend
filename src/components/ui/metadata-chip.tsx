import { forwardRef, type HTMLAttributes, type ReactNode } from 'react'
import { cn } from '#nubols/lib/utils'
import { capabilityMetadata, formatMetadataCount, type CapabilityIconKind } from './capability-metadata'

export interface MetadataChipProps extends HTMLAttributes<HTMLSpanElement> {
  icon?: ReactNode
}

export const MetadataChip = forwardRef<HTMLSpanElement, MetadataChipProps>(function MetadataChip(
  { children, className, icon, ...props },
  ref,
) {
  return (
    <span
      ref={ref}
      className={cn(
        // A `control` (index.css): 20px at 10px text; 8px corners at that size.
        'control inline-flex bg-[var(--legacy-white-06)] text-ui-2xs leading-none text-[var(--color-text-muted)] [--round:0.8]',
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </span>
  )
})

export interface CapabilityCountChipProps extends Omit<MetadataChipProps, 'children' | 'icon'> {
  count: number
  kind: CapabilityIconKind
}

export const CapabilityCountChip = forwardRef<HTMLSpanElement, CapabilityCountChipProps>(function CapabilityCountChip(
  { count, kind, ...props },
  ref,
) {
  const metadata = capabilityMetadata[kind]
  const Icon = metadata.icon
  return (
    <MetadataChip ref={ref} icon={<Icon aria-hidden="true" />} {...props}>
      {formatMetadataCount(count, metadata.singular, metadata.plural)}
    </MetadataChip>
  )
})
