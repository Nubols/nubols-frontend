import { cva } from 'class-variance-authority'

export const tabsListVariants = cva(
  'inline-flex max-w-full items-center overflow-x-auto',
  {
    variants: {
      variant: {
        glass:
          'rounded-[var(--radius-control)] bg-[var(--color-surface-glass-subtle)] backdrop-blur-[var(--blur-subtle)]',
        panel:
          'rounded-[var(--radius-control)] bg-[var(--color-surface-panel)]',
      },
      size: {
        compact: 'h-[var(--control-height-sm)]',
        default: 'h-[var(--control-height-md)]',
      },
    },
    defaultVariants: {
      variant: 'glass',
      size: 'default',
    },
  },
)

export const tabsTriggerVariants = cva(
  [
    'relative inline-flex h-full shrink-0 cursor-pointer items-center justify-center',
    'gap-1.5 px-3 text-ui-sm text-[var(--color-text-subtle)]',
    'outline-none transition-[color,background-color,border-color] duration-[var(--motion-duration-deliberate)]',
    'hover:text-[var(--color-text-secondary)]',
    'focus-visible:[outline:var(--focus-ring-width-strong)_solid_var(--focus-ring-color-strong)]',
    'focus-visible:-outline-offset-2',
    'disabled:pointer-events-none disabled:opacity-40',
  ],
  {
    variants: {
      variant: {
        segmented: [
          'min-w-[72px]',
          'hover:bg-[var(--color-surface-hover)]',
          'data-[state=active]:bg-[var(--color-surface-tab-selected)]',
          'data-[state=active]:hover:bg-[var(--color-surface-tab-selected)]',
          'data-[state=active]:text-[var(--color-text-primary)]',
        ]
      },
    },
    defaultVariants: {
      variant: 'segmented',
    },
  },
)
