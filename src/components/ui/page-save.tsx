import { Save } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { usePhone } from '#nubols/hooks/usePhone'
import { Button, type ButtonProps } from './button'

/**
 * The Save of a page that edits something. On phones it goes in the page's
 * overlay (PhonePage) and stays at the bottom right, in reach of the thumb, and
 * above the message box where there is one.
 */
export function PageSave({ saving, children, ...props }: Omit<ButtonProps, 'children'> & { saving: boolean; children: ReactNode }) {
  const phone = usePhone()
  const button = useRef<HTMLButtonElement>(null)
  const [box, setBox] = useState(0)
  useLayoutEffect(() => {
    const composer = phone ? button.current?.closest('[data-workspace-surface]')?.querySelector('[data-composer]') : null
    if (!composer) return
    const observer = new ResizeObserver(() => setBox(composer.getBoundingClientRect().height))
    observer.observe(composer, { box: 'border-box' })
    return () => { observer.disconnect(); setBox(0) }
  }, [phone])
  if (phone) return (
    <Button {...props} ref={button} variant="primary" radius="marketing-pill" style={{ bottom: box ? box + 12 : 'max(var(--page-edge), env(safe-area-inset-bottom, 0px))' }}
      className="absolute right-4 h-(--page-button) items-center gap-2 px-5 text-ui-md shadow-[var(--shadow-surface)] disabled:bg-[var(--color-surface-selected)] disabled:text-[var(--color-text-muted)] disabled:opacity-100">
      <Save size={16} />{saving ? 'Saving…' : 'Save'}
    </Button>
  )
  return <Button {...props} variant="primary" className="gap-1.5"><Save size={13} />{saving ? 'Saving…' : children}</Button>
}
