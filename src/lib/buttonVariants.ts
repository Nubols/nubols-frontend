import { cva } from 'class-variance-authority'

export const buttonVariants = cva(
  'control inline-flex shrink-0 cursor-pointer select-none justify-center whitespace-nowrap border border-transparent font-medium outline-none transition-[color,background-color,border-color,box-shadow,opacity] duration-[var(--motion-duration-fast)] ease-[var(--motion-ease-standard)] hover:duration-0 [--control-border:1px] focus-visible:[outline:var(--focus-ring-width-strong)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-40',
  {
    variants: {
      variant: {
        primary: 'bg-[var(--color-control-primary)] text-[var(--color-control-on-primary)] hover:bg-[var(--color-control-primary-hover)]',
        secondary: 'bg-[var(--color-control-glass)] text-[var(--color-text-secondary)] backdrop-blur-[var(--blur-glass)] hover:bg-[var(--color-control-glass-hover)] hover:text-[var(--color-text-primary)]',
        recessed: 'bg-[var(--color-surface-recessed)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]',
        glass: 'bg-[var(--color-control-glass)] text-[var(--color-text-secondary)] backdrop-blur-[var(--blur-glass)] hover:bg-[var(--color-control-glass-hover)] hover:text-[var(--color-text-primary)]',
        ghost: 'text-[var(--color-text-muted)] hover:bg-[var(--legacy-white-06)] hover:text-[var(--color-text-primary)]',
        danger: 'bg-[var(--color-status-danger-surface-muted)] text-[var(--color-status-danger)] hover:bg-[var(--color-status-danger-surface)] hover:text-[var(--color-status-danger-strong)]',
      },
      // Height = one line + 2 × --pad em of the button's own text (`control`
      // in index.css) + the 1px border, so it grows with the type. The pads
      // give the earlier heights at the default text: 28, 32, 36, 44 and 52px.
      size: {
        compact: 'mobile-control text-xs [--pad:calc(5/12)]',
        small: 'mobile-control text-xs [--pad:calc(7/12)]',
        default: 'text-xs [--pad:calc(9/12)]',
        large: 'text-sm [--pad:calc(11/14)]',
        hero: 'text-sm [--pad:calc(15/14)]',
      },
      // The radius as a share of half the height inside the border
      // (`--round`), so corners keep their proportion at any size: 12px on
      // the 36px button, 8px on the 28px one, and a pill.
      radius: {
        default: '[--round:calc(12/17)]',
        compact: '[--round:calc(8/13)]',
        'marketing-pill': '[--round:1]',
      },
    },
    compoundVariants: [
      { size: 'compact', radius: 'default', className: '[--round:calc(8/13)]' },
    ],
    defaultVariants: { variant: 'secondary', size: 'default', radius: 'default' },
  }
)

