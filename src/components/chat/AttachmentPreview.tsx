import { useState } from 'react'
import { Paperclip, X } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { ImagePreview } from './ImagePreview'
import { useObjectUrl } from '#nubols/lib/objectUrl'

export function AttachmentPreview({ file, disabled, onRemove }: { file: File; disabled: boolean; onRemove: () => void }) {
  const [failedFile, setFailedFile] = useState<File | null>(null)
  const reducedMotion = useReducedMotion()
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(file.name)
  const url = useObjectUrl(isImage ? file : null)
  const image = isImage && failedFile !== file
  return <motion.div tabIndex={0} aria-label={file.name}
      initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={image
        ? 'group relative size-24 shrink-0 rounded-lg bg-[var(--color-surface-recessed)]'
        : 'group relative flex h-(--control-height-sm) max-w-[220px] shrink-0 items-center gap-1.5 rounded-lg bg-[var(--color-surface-recessed)] px-2 pr-7 text-ui-xs text-[var(--color-text-secondary)]'}>
      {image ? url && <ImagePreview src={url} label={file.name} onError={() => setFailedFile(file)} className="h-full w-full rounded-lg" />
        : <><Paperclip size={10} className="shrink-0" /><span className="truncate">{file.name}</span><span className="shrink-0 text-[var(--color-text-muted)]">{Math.ceil(file.size / 1024)} KB</span></>}
      <button type="button" disabled={disabled} aria-label={`Remove ${file.name}`} onClick={onRemove} className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full opacity-0 shadow-[0_1px_4px_rgb(0_0_0/35%)] transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 disabled:cursor-not-allowed [@media(hover:none)]:opacity-100"
        style={{ backgroundColor: 'var(--color-control-primary)', color: 'var(--color-control-on-primary)' }}><X size={12} /></button>
    </motion.div>
}
