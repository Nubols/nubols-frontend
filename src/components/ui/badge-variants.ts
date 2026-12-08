import { cva } from 'class-variance-authority'

export const badgeVariants = cva(
  // A pill `control` (index.css): height, padding and the rounded ends'
  // correction from the type. 20px and 24px at the default text.
  'control inline-flex w-fit shrink-0 justify-center whitespace-nowrap font-medium [--round:1]',
  {
    variants: {
      tone: {
        neutral: 'bg-[var(--color-surface-selected)] text-[var(--color-text-muted)]',
        info: 'bg-[var(--color-status-info-surface)] text-[var(--color-status-info)]',
        success: 'bg-[var(--color-status-success-surface)] text-[var(--color-status-success)]',
        warning: 'bg-[var(--color-status-warning-surface)] text-[var(--color-status-warning)]',
        danger: 'bg-[var(--color-status-danger-surface-muted)] text-[var(--color-status-danger)]',
      },
      size: {
        // leading-none after the size: tailwind-merge drops an earlier one.
        compact: 'text-[10px] leading-none [--pad:0.5]',
        default: 'text-[11px] leading-none [--pad:calc(6.5/11)]',
      },
    },
    defaultVariants: { tone: 'neutral', size: 'compact' },
  },
)

export const statusDotVariants = cva('h-1.5 w-1.5 shrink-0 rounded-[var(--radius-pill)]', {
  variants: {
    tone: {
      neutral: 'bg-[var(--color-text-disabled)]',
      info: 'bg-[var(--color-status-info-strong)]',
      success: 'bg-[var(--color-status-success-strong)]',
      warning: 'bg-[var(--color-status-warning-strong)]',
      danger: 'bg-[var(--color-status-danger-strong)]',
    },
  },
  defaultVariants: { tone: 'neutral' },
})
