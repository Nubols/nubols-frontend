import { useContext, type ReactNode } from 'react'
import { cn } from '#nubols/lib/utils'
import { SettingsTitleContext } from '#nubols/lib/settingsTitle'

/*
 * The building blocks of every settings page: a plain title, sections, and
 * rows with the label and description on the left and the control on the
 * right, separated by hairlines. No boxes around content.
 */

export function SettingsPage({ title, description, children }: {
  title: string
  description?: ReactNode
  children: ReactNode
}) {
  const beside = useContext(SettingsTitleContext)
  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="flex min-w-0 items-center gap-2 pr-8">
        <h2 className="shrink-0 text-ui-xl font-semibold text-[var(--color-text-primary)]">{title}</h2>
        {beside}
      </div>
      {description && <p className="mt-1 mobile-secondary text-ui-sm leading-5 text-[var(--color-text-muted)]">{description}</p>}
      <div className="mt-3 space-y-8">{children}</div>
    </div>
  )
}

export function SettingsSection({ title, description, children, className }: {
  title?: string
  description?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={className}>
      {title && <h3 className="text-ui-xl font-semibold text-[var(--color-text-primary)]">{title}</h3>}
      {description && <p className="mt-1 mobile-secondary text-ui-sm leading-5 text-[var(--color-text-muted)]">{description}</p>}
      <div className={cn('divide-y divide-[var(--color-border-subtle)]', title && 'mt-2')}>{children}</div>
    </section>
  )
}

export function SettingsRow({ label, description, children, htmlFor, className }: {
  label: ReactNode
  description?: ReactNode
  /** The control, aligned right. */
  children?: ReactNode
  /** Points the label at its input. */
  htmlFor?: string
  className?: string
}) {
  const Label = htmlFor ? 'label' : 'div'
  return (
    <div className={cn('settings-row py-3.5 sm:flex sm:items-center sm:justify-between sm:gap-8', className)}>
      <div className="settings-row-text min-w-0 flex-1">
        <Label htmlFor={htmlFor} className="flex items-center gap-2 text-ui-md text-[var(--color-text-primary)]">{label}</Label>
        {description && <div className="settings-row-description mt-0.5 mobile-secondary text-ui-sm leading-5 text-[var(--color-text-muted)]">{description}</div>}
      </div>
      {children !== undefined && <div className="settings-row-control flex flex-wrap items-center justify-end gap-2 sm:shrink-0">{children}</div>}
    </div>
  )
}
