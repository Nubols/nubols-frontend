import { Component, useContext, useEffect, useState, forwardRef, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { DocumentAsideContext } from '#nubols/hooks/documentAside'
import { SidePanel } from './side-panel'
import { cn } from '#nubols/lib/utils'
import { useEdgeFade } from '#nubols/hooks/useEdgeFade'
import { ScrollArea } from './scroll-area'

export function DocumentEditor({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={cn('w-full min-w-0', className)} {...props} />
}

interface DocumentIdentityProps extends HTMLAttributes<HTMLDivElement> {
  /** Shown to the left of the name. */
  icon?: ReactNode
  name: string
  description: string
  namePlaceholder?: string
  descriptionPlaceholder?: string
  showDescription?: boolean
  nameDisabled?: boolean
  onNameChange: (value: string) => void
  onDescriptionChange: (value: string) => void
}

export function DocumentIdentity({
  className,
  icon,
  name,
  description,
  namePlaceholder = 'Title',
  descriptionPlaceholder = 'Description...',
  showDescription = true,
  nameDisabled = false,
  onNameChange,
  onDescriptionChange,
  ...props
}: DocumentIdentityProps) {
  return (
    <div className={cn('mb-8', className)} {...props}>
      <div className="flex items-baseline gap-3">
        {/* Level with the middle of the name's capitals in any font: fonts leave
            different space above and below their letters. */}
        {icon && <span className="flex shrink-0 items-center text-[clamp(1.85rem,4vw,2.65rem)] font-semibold leading-none before:w-0 before:content-['\200b'] before:[text-box:trim-both_cap_alphabetic] max-md:text-base">{icon}</span>}
        <input
          aria-label="Name"
          value={name}
          disabled={nameDisabled}
          onChange={event => onNameChange(event.target.value)}
          placeholder={namePlaceholder}
          className="block w-full min-w-0 border-0 bg-transparent p-0 text-[clamp(1.85rem,4vw,2.65rem)] font-semibold leading-tight tracking-[-0.035em] text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-disabled)] disabled:cursor-not-allowed disabled:opacity-55"
        />
      </div>
      {showDescription && <textarea
        aria-label="Description"
        value={description}
        onChange={event => onDescriptionChange(event.target.value)}
        placeholder={descriptionPlaceholder}
        rows={1}
        // On a PC the empty space around the text is part of it, to click on.
        className="mt-4 block min-h-[3.5rem] w-full sm:-mx-1.5 sm:-mb-12 sm:mt-1 sm:min-h-[7.25rem] sm:w-[calc(100%+0.75rem)] sm:px-1.5 sm:pb-12 sm:pt-3 resize-none overflow-hidden border-0 bg-transparent p-0 text-base leading-7 text-[var(--color-text-secondary)] outline-none [field-sizing:content] placeholder:text-[var(--color-text-disabled)]"
      />}
    </div>
  )
}

interface DocumentSectionProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  title: ReactNode
  description?: ReactNode
  /** At the right of the title. */
  action?: ReactNode
}

export function DocumentSection({ className, title, description, action, children, ...props }: DocumentSectionProps) {
  return (
    <div className={cn('mt-7', className)} {...props}>
      <div className="mb-2.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-ui-xs font-semibold uppercase tracking-[0.16em] text-[var(--color-text-muted)]">{title}</h2>
          {/* Takes no height: the section stays put when its button comes and goes. */}
          {action && <div className="flex h-0 shrink-0 items-center">{action}</div>}
        </div>
        {description && <p className="mt-1 text-ui-sm leading-5 text-[var(--color-text-subtle)]">{description}</p>}
      </div>
      {children}
    </div>
  )
}

/**
 * The document's text. Plain like the title: no box. It fills its column and
 * scrolls on its own once it is longer than the space, fading at an edge with
 * more past it. The text grows inside a scroll area, so the scrollbar stays
 * out of the fade and can show the pointer; a text field's own bar cannot.
 */
export const DocumentBody = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function DocumentBody(
  { className, ...props },
  ref,
) {
  const fade = useEdgeFade<HTMLDivElement>('y')
  return (
    <div className="relative min-h-[16rem] flex-1">
      <ScrollArea type="auto" className="!absolute inset-0" viewportRef={fade} viewportClassName="edge-fade-y scroll-py-8 [&>div]:!grid [&>div]:min-h-full">
        <textarea
          ref={ref}
          className={cn(
            'block w-full resize-none border-0 bg-transparent py-1 pl-0 pr-4 text-ui-md leading-6 text-[var(--color-text-primary)] outline-none [field-sizing:content] placeholder:text-[var(--color-text-disabled)]',
            className,
          )}
          {...props}
        />
      </ScrollArea>
    </div>
  )
})

export function DocumentAdvanced({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('mt-9 border-t border-white/[0.07] pt-6', className)} {...props}>
      {children}
    </div>
  )
}

export function DocumentSettingsGroupTitle({ className, children }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('mb-1 text-ui-2xs font-semibold uppercase tracking-[0.18em] text-[var(--color-text-muted)]', className)}>{children}</h3>
}

export function DocumentSettingsRow({
  className,
  title,
  description,
  children,
}: HTMLAttributes<HTMLDivElement> & { title: ReactNode; description?: ReactNode }) {
  return (
    <div className={cn('grid min-h-14 grid-cols-1 items-center gap-2 border-b border-white/[0.07] py-2.5 sm:grid-cols-[minmax(0,1fr)_13rem] sm:gap-6', className)}>
      <div className="min-w-0">
        <p className="text-ui-md font-medium text-[var(--color-text-primary)]">{title}</p>
        {description && <p className="mt-0.5 text-ui-xs leading-4 text-[var(--color-text-subtle)]">{description}</p>}
      </div>
      <div className="min-w-0 sm:flex sm:justify-end">{children}</div>
    </div>
  )
}

export const DocumentInlineInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function DocumentInlineInput(
  { className, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cn('w-full border-0 border-b border-white/[0.08] bg-transparent px-0 py-2 text-ui-md text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-disabled)] focus:border-white/20', className)}
      {...props}
    />
  )
})

/**
 * Two columns when the editor is wide enough: the document (identity and body) on the left,
 * its settings in a panel on the right. Narrow screens stack them.
 */
const asideStyle = 'document-aside px-4 pb-8 pt-[calc(var(--desktop-titlebar-height,0px)+1.5rem)] empty:hidden'
/** A little longer than the panel takes to close. */
const ASIDE_CLOSE_MS = 320

/**
 * What the page puts in the panel goes away with what it was editing, before
 * the panel has closed: a still copy stays in its place until then. A class,
 * as only a class can look at the page right before React changes it.
 */
class AsideContent extends Component<{ open: boolean; onSlot: (slot: HTMLElement | null) => void }> {
  private live: HTMLElement | null = null
  private copy: HTMLElement | null = null
  private timer = 0
  private setLive = (element: HTMLElement | null) => { this.live = element; this.props.onSlot(element) }
  private setCopy = (element: HTMLElement | null) => { this.copy = element }

  private viewport = () => this.live?.closest('[data-radix-scroll-area-viewport]')

  getSnapshotBeforeUpdate(before: { open: boolean }): { nodes: Node[]; scrolled: number } | null {
    if (!before.open || this.props.open || !this.live) return null
    return { nodes: [...this.live.childNodes].map(node => node.cloneNode(true)), scrolled: this.viewport()?.scrollTop ?? 0 }
  }

  componentDidUpdate(before: { open: boolean }, _state: unknown, content: { nodes: Node[]; scrolled: number } | null) {
    if (before.open === this.props.open) return
    window.clearTimeout(this.timer)
    this.copy?.replaceChildren(...content?.nodes ?? [])
    this.viewport()?.scrollTo({ top: content?.scrolled ?? 0 })
    if (content) this.timer = window.setTimeout(() => this.copy?.replaceChildren(), ASIDE_CLOSE_MS)
  }

  componentWillUnmount() { window.clearTimeout(this.timer) }

  render() {
    return <>
      <aside ref={this.setLive} aria-label="Settings" className={asideStyle} />
      <div ref={this.setCopy} aria-hidden inert className={asideStyle} />
    </>
  }
}

/**
 * The settings of what a page edits, in a panel at its right, as a chat's tools.
 * It stays on the page while closed: opening, it makes room little by little, so
 * the message box moves aside instead of jumping to its new width.
 */
export function DocumentAside({ open, onSlot }: { open: boolean; onSlot: (slot: HTMLElement | null) => void }) {
  // A page that starts with it open slides it in too.
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(open))
    return () => cancelAnimationFrame(frame)
  }, [open])
  return (
    <SidePanel id="document-settings" label="Settings" open={shown}>
      <ScrollArea className="h-full" viewportClassName="overscroll-contain [&>div]:!block" scrollbarClassName="!top-[var(--desktop-titlebar-height,0px)]">
        <AsideContent open={open} onSlot={onSlot} />
      </ScrollArea>
    </SidePanel>
  )
}

export function DocumentLayout({ className, aside, children, ...props }: HTMLAttributes<HTMLDivElement> & { aside?: ReactNode }) {
  const slot = useContext(DocumentAsideContext)
  if (!aside) return <div className={cn('flex min-h-[calc(100dvh-12rem)] min-w-0 flex-col', className)} {...props}>{children}</div>
  // Sized by the editor's own width, not the window: hosts add sidebars and
  // Windows display scaling shrinks the CSS viewport. See .document-layout.
  return (
    <div className="document-layout-frame">
      <div data-aside={slot ? 'panel' : undefined} className={cn('document-layout', className)} {...props}>
        <div className="flex min-w-0 flex-col">{children}</div>
        {slot ? createPortal(aside, slot) : <aside aria-label="Settings" className="min-w-0">{aside}</aside>}
      </div>
    </div>
  )
}

/**
 * Settings: grouped fields with labels above full-width controls. A card beside
 * the document; plain and edge to edge when stacked below it (see .document-panel).
 */
export function DocumentPanel({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('document-panel', className)}
      {...props}
    />
  )
}

export function DocumentPanelGroup({ className, title, children, ...props }: Omit<HTMLAttributes<HTMLDivElement>, 'title'> & { title: ReactNode }) {
  return (
    <div className={cn('border-t border-white/[0.07] pt-3 first:border-t-0 first:pt-0 [&+&]:mt-4', className)} {...props}>
      <h3 className="mb-1 text-ui-2xs font-semibold uppercase tracking-[0.18em] text-[var(--color-text-muted)]">{title}</h3>
      {children}
    </div>
  )
}

/** One setting: its label and hint above a control that takes the full width. */
export function DocumentField({
  className,
  title,
  description,
  htmlFor,
  children,
}: HTMLAttributes<HTMLDivElement> & { title: ReactNode; description?: ReactNode; htmlFor?: string }) {
  const Label = htmlFor ? 'label' : 'p'
  return (
    <div className={cn('py-2', className)}>
      <Label htmlFor={htmlFor} className="block text-ui-sm font-medium text-[var(--color-text-primary)]">{title}</Label>
      {description && <p id={htmlFor ? `${htmlFor}-description` : undefined} className="mt-0.5 text-ui-xs leading-4 text-[var(--color-text-subtle)]">{description}</p>}
      <div className="mt-2 min-w-0 [&>*]:!w-full [&>[data-skeleton]>*]:!w-full">{children}</div>
    </div>
  )
}
