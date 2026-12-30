import { Slot } from '@radix-ui/react-slot'
import { type VariantProps } from 'class-variance-authority'
import { forwardRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react'
import { cn } from '#nubols/lib/utils'

import { buttonVariants } from '#nubols/lib/buttonVariants'

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, radius, asChild = false, type, ...props },
  ref,
) {
  const Comp = asChild ? Slot : 'button'
  return <Comp ref={ref} type={asChild ? undefined : (type ?? 'button')} className={cn(buttonVariants({ variant, size, radius }), className)} {...props} />
})

export interface LinkButtonProps
  extends AnchorHTMLAttributes<HTMLAnchorElement>,
    VariantProps<typeof buttonVariants> {
  disabled?: boolean
}

export const LinkButton = forwardRef<HTMLAnchorElement, LinkButtonProps>(function LinkButton(
  { className, variant, size, radius, disabled = false, onClick, tabIndex, ...props },
  ref,
) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (disabled) {
      event.preventDefault()
      return
    }
    onClick?.(event)
  }

  return <a
    ref={ref}
    aria-disabled={disabled || undefined}
    tabIndex={disabled ? -1 : tabIndex}
    className={cn(buttonVariants({ variant, size, radius }), disabled && 'pointer-events-none opacity-40', className)}
    onClick={handleClick}
    {...props}
  />
})

type IconButtonSize = 'compact' | 'small' | 'default' | 'large'

export interface IconButtonProps extends Omit<ButtonProps, 'aria-label' | 'children' | 'size'> {
  label: string
  children: ReactNode
  size?: IconButtonSize
}


export const mobileSidebarToggleButtonClassName =
  '!rounded-full size-(--page-button) border-0 bg-[var(--color-surface-panel)] text-[var(--color-text-primary)] shadow-[var(--shadow-surface)] backdrop-blur-md hover:bg-[var(--color-surface-hover)]'

export const desktopSidebarExpandButtonClassName =
  'size-(--control-height-md) border-0 text-[var(--color-text-muted)] hover:!bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]'

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { className, label, size = 'default', ...props },
  ref,
) {
  // `control-square`: as wide as the button is tall, the icon centred.
  return <Button ref={ref} aria-label={label} size={size} className={cn('control-square', className)} {...props} />
})
