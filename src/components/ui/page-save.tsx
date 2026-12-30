import { Plus, Save, Trash2 } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { useComposerHeight } from '#nubols/hooks/useComposerHeight'
import { usePhone } from '#nubols/hooks/usePhone'
import { Button, IconButton, type ButtonProps } from './button'
import { ConfirmPopover } from './confirm-popover'

/** The Save of a page that edits something. On phones, a round icon at the page's top right, across from the arrow back; fainter while there is nothing to save. */
export function PageSave({ saving, children, ...props }: Omit<ButtonProps, 'children' | 'size'> & { saving: boolean; children: string }) {
  if (usePhone()) return (
    <IconButton {...props} label={saving ? 'Saving…' : children} variant="primary"
      className="absolute right-4 top-(--page-top) z-20 size-(--page-button) !rounded-full shadow-[var(--shadow-surface)] disabled:text-[color-mix(in_srgb,var(--color-control-on-primary)_45%,var(--color-control-primary))] disabled:opacity-100">
      <Save size={20} className={saving ? 'animate-pulse' : undefined} />
    </IconButton>
  )
  return <Button {...props} variant="primary" className="gap-1.5"><Save size={13} />{saving ? 'Saving…' : children}</Button>
}

/** On phones, the button of a list that adds to it: a round + at the page's top right, where the Save of what it opens will be. */
export function PageNew({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <IconButton label={label} onClick={onClick} variant="primary"
      className="absolute right-4 top-(--page-top) z-[11] size-(--page-button) !rounded-full shadow-[var(--shadow-surface)]">
      <Plus size={22} />
    </IconButton>
  )
}

/** On phones, the delete button of what a page edits: at the bottom right, above the message box where there is one. It asks first. */
export function PageDelete({ title, description, disabled, onDelete }: { title: string; description: ReactNode; disabled?: boolean; onDelete: () => void }) {
  const place = useRef<HTMLDivElement>(null)
  const box = useComposerHeight(place)
  return (
    <div ref={place} style={{ bottom: box ? box + 12 : 'max(var(--page-edge), env(safe-area-inset-bottom, 0px))' }} className="absolute right-4 z-10">
      <ConfirmPopover title={title} description={description} onConfirm={onDelete} side="top" align="end" trigger={
        <Button variant="danger" radius="marketing-pill" disabled={disabled}
          className="h-(--page-button) items-center gap-2 bg-[color-mix(in_srgb,var(--color-status-danger)_16%,var(--color-surface-panel))] px-5 text-ui-md shadow-[var(--shadow-surface)]">
          <Trash2 size={16} />Delete
        </Button>} />
    </div>
  )
}
