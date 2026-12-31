import { ImageStrip, StripItem } from '#nubols/components/chat/ImageStrip'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { Button, IconButton } from '#nubols/components/ui/button'
import { messageImages, uploadAttachment, deleteAttachment } from '#nubols/lib/api'
import { useCommands } from '#nubols/hooks/useCommands'
import { useLongestLine } from '#nubols/hooks/useLongestLine'
import { isCommandMessage } from '#nubols/lib/commandPalette'
import { messageAttachments, type MessageAttachment } from '#nubols/lib/messageAttachments'
import { editImageTokens, imageSpans } from '#nubols/lib/imageInput'
import { getRuntimeHostServices } from '#nubols/runtime/hostServices'
import { ImagePreview } from './ImagePreview'

function useMessageImageState(chat: string | undefined, content: string) {
  const [loaded, setLoaded] = useState<{ chat: string; content: string; images: { label: string; url: string }[]; failed?: boolean } | null>(null)
  useEffect(() => {
    if (!chat || !messageAttachments(content).entries.length) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = (attempt: number) => {
      void messageImages(chat, content, controller.signal).then(images => { if (!controller.signal.aborted) setLoaded({ chat, content, images }) }).catch(() => {
        if (controller.signal.aborted) return
        if (attempt < 3) timer = setTimeout(() => load(attempt + 1), 250 * (attempt + 1))
        else setLoaded({ chat, content, images: [], failed: true })
      })
    }
    load(0)
    return () => { controller.abort(); if (timer) clearTimeout(timer) }
  }, [chat, content])
  const current = loaded?.chat === chat && loaded?.content === content ? loaded : null
  // Until the runtime answers, a message with image attachments keeps their
  // places at the top instead of flashing file names at the bottom.
  const imageCount = messageAttachments(content).entries.filter(entry => entry.label || IMAGE_NAME.test(entry.name)).length
  return { images: current?.images ?? [], pendingImages: chat && !current ? imageCount : 0 }
}
const IMAGE_NAME = /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i

function useMessageImages(chat: string | undefined, content: string) {
  return useMessageImageState(chat, content).images
}

export function UserMessageContent({ chat, content, steered }: { chat?: string; content: string; steered?: boolean }) {
  const { images, pendingImages } = useMessageImageState(chat, content)
  // A message steered into a running reply goes to the model, command or not.
  const commands = useCommands(!steered && content.trimStart().startsWith('/'))
  const command = !steered && isCommandMessage(content, commands)
  const parsed = messageAttachments(content)
  const textRef = useRef<HTMLDivElement>(null)
  useLongestLine(textRef, '[data-message-row]', parsed.text)
  return <>
    {pendingImages > 0 && <div className="flex max-w-full flex-wrap justify-end gap-2" aria-busy="true">
      {Array.from({ length: pendingImages }, (_, index) => <div key={index} className="size-20 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-recessed)]" />)}
    </div>}
    {images.length > 0 && <div className="flex max-w-full flex-wrap justify-end gap-2">
      {images.map((image, index) => <ImagePreview key={index} src={image.url} label={image.label} className="size-20 rounded-xl border border-[var(--color-border-default)]" />)}
    </div>}
    <div className="min-w-0 max-w-full type-scope text-surface rounded-xl bg-white/[0.08] [--pad:0.25] px-[calc(var(--px)-0.125em)] text-ui-lg leading-7 text-white/90">
      {/* Not cn(): it would drop text-surface-copy as another text color. */}
      <div ref={textRef} data-command={command || undefined} className={`text-surface-copy max-w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${command ? 'text-[var(--color-data-series-1)]' : ''}`}>{parsed.text}</div>
      {!images.length && !pendingImages && parsed.names.length > 0 && <div className="flex flex-wrap gap-1.5 pb-2 pt-2">{parsed.names.map((name, index) => <span key={index} className="max-w-56 truncate rounded bg-[var(--color-surface-recessed)] px-2 py-1 text-xs text-[var(--color-text-muted)]">{name}</span>)}</div>}
    </div>
  </>
}

type EditAttachment = MessageAttachment & { url?: string; bytes?: number }
export function UserMessageEditor({ chat, content, cwd, allowed, onCancel, onSubmit }: {
  chat?: string; content: string; cwd: string; allowed: boolean; onCancel: () => void; onSubmit: (content: string) => Promise<void>
}) {
  const parsed = messageAttachments(content)
  const [text, setText] = useState(parsed.text)
  const [entries, setEntries] = useState<EditAttachment[]>(parsed.entries)
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const originalImages = useMessageImages(chat, content)
  const input = useRef<HTMLInputElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const owned = useRef(new Set<string>())
  const urls = useRef(new Set<string>())
  const disposed = useRef(false)
  const submitting = useRef(false)
  const adding = useRef(false)
  const nextImage = useRef(Math.max(0, ...parsed.entries.map(entry => Number(entry.label?.match(/\d+/)?.[0] ?? 0))) + 1)
  useLayoutEffect(() => {
    const element = textarea.current
    if (!element) return
    const resize = () => { element.style.height = 'auto'; element.style.height = `${element.scrollHeight}px` }
    resize()
    let width = element.clientWidth
    const observer = new ResizeObserver(() => {
      if (element.clientWidth !== width) { width = element.clientWidth; resize() }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [text])
  useEffect(() => {
    disposed.current = false
    const ownedFiles = owned.current
    const previewUrls = urls.current
    textarea.current?.focus()
    return () => {
      disposed.current = true
      if (!submitting.current) for (const path of ownedFiles) void deleteAttachment(path).catch(() => {})
      for (const url of previewUrls) URL.revokeObjectURL(url)
    }
  }, [])
  const remove = (entry: EditAttachment) => {
    setEntries(current => current.filter(item => item !== entry))
    if (entry.label) setText(current => current.replaceAll(entry.label!, ''))
    if (entry.url && urls.current.delete(entry.url)) URL.revokeObjectURL(entry.url)
    if (owned.current.delete(entry.path)) void deleteAttachment(entry.path).catch(() => {})
  }
  const addImages = async (files: { file: File; path?: string }[]) => {
    if (adding.current || disposed.current) return
    setError('')
    const existingBytes = entries.reduce((total, entry) => {
      if (entry.bytes !== undefined) return total + entry.bytes
      const image = originalImages.find(image => image.label === (entry.label ?? `Image attachment: ${entry.name}`))
      return total + (image ? Math.floor((image.url.length - image.url.indexOf(',') - 1) * 3 / 4) : 0)
    }, 0)
    if (entries.length + files.length > 10 || files.some(({ file }) => !file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) || existingBytes + files.reduce((total, entry) => total + entry.file.size, 0) > 25 * 1024 * 1024) {
      setError('Choose up to 10 images, each smaller than 10 MiB and 25 MiB total.'); return
    }
    adding.current = true
    setBusy(true)
    let cursor = textarea.current?.selectionStart ?? text.length
    let selectionEnd = textarea.current?.selectionEnd ?? cursor
    try {
      for (const { file, path: originalPath } of files) {
        const path = originalPath ?? await uploadAttachment(file, cwd)
        if (!originalPath) owned.current.add(path)
        if (disposed.current) { if (!originalPath) { owned.current.delete(path); await deleteAttachment(path) }; return }
        const label = `[Image ${nextImage.current++}]`
        const url = URL.createObjectURL(file)
        urls.current.add(url)
        setEntries(current => [...current, { path, name: file.name, label, url, bytes: file.size }])
        const start = cursor, end = selectionEnd, inserted = label + ' '
        setText(current => current.slice(0, start) + inserted + current.slice(end))
        cursor = start + inserted.length; selectionEnd = cursor
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
    finally {
      adding.current = false
      if (!disposed.current) { setBusy(false); requestAnimationFrame(() => { textarea.current?.focus(); textarea.current?.setSelectionRange(cursor, cursor) }) }
    }
  }
  const submit = async () => {
    if (!allowed || busy || (!text.trim() && !entries.length)) return
    setBusy(true); setError('')
    submitting.current = true
    setSending(true)
    try {
      const footer = entries.length ? '\n\nAttached files:\n' + entries.map(entry => (entry.label ? entry.label + '\t' : '') + entry.path).join('\n') : ''
      await onSubmit(text + footer)
      owned.current.clear()
      if (!disposed.current) onCancel()
    } catch (reason) {
      if ((reason as { preserveAttachments?: boolean })?.preserveAttachments) owned.current.clear()
      submitting.current = false
      if (!disposed.current) setSending(false)
      if (!disposed.current) { setError(reason instanceof Error ? reason.message : String(reason)); setBusy(false) }
      else for (const path of owned.current) void deleteAttachment(path).catch(() => {})
    }
  }
  return <div className="w-[min(42rem,100%)] min-w-0 rounded-2xl bg-[var(--color-surface-selected)] p-3 text-[var(--color-text-primary)]">
    {entries.length > 0 && <ImageStrip className="-mx-1.5 -mt-1.5 mb-1.5 px-1.5 pb-1.5 pt-1.5 [--strip-inset:0.375rem]">
      {entries.map(entry => {
        const url = entry.url ?? originalImages.find(image => image.label === (entry.label ?? `Image attachment: ${entry.name}`))?.url
        return <StripItem key={entry.path}><div className="group relative size-20 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-recessed)]">
          {url ? <ImagePreview src={url} label={entry.label ?? 'Attached image'} className="size-full rounded-xl" /> : <span className="block overflow-hidden p-2 text-xs">{entry.name}</span>}
          <button type="button" aria-label={`Remove ${entry.name}`} disabled={busy} onClick={() => remove(entry)} className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-[var(--color-control-primary)] text-[var(--color-control-on-primary)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"><X size={12} /></button>
        </div></StripItem>
      })}
    </ImageStrip>}
    <textarea ref={textarea} value={text} rows={3} aria-label="Edit your message" disabled={busy} className="block min-h-[72px] w-full resize-none overflow-hidden bg-transparent text-sm leading-6 outline-none"
      onChange={event => {
        const edited = editImageTokens(text, event.target.value, entries.flatMap(entry => entry.label ? [entry.label] : []))
        setText(edited.value)
        for (const entry of entries) if (entry.label && text.includes(entry.label) && !edited.value.includes(entry.label)) remove(entry)
      }}
      onKeyDown={event => {
        const input = event.currentTarget
        if (event.shiftKey || input.selectionStart !== input.selectionEnd) return
        const position = input.selectionStart
        const span = imageSpans(text, entries.flatMap(entry => entry.label ? [entry.label] : [])).find(span =>
          event.key === 'ArrowLeft' ? position > span.start && position <= span.end :
          event.key === 'ArrowRight' ? position >= span.start && position < span.end : false)
        if (span) { event.preventDefault(); const target = event.key === 'ArrowLeft' ? span.start : span.end; input.setSelectionRange(target, target) }
      }}
      onPaste={event => {
        const files = [...event.clipboardData.items].filter(item => item.type.startsWith('image/')).flatMap(item => { const file = item.getAsFile(); return file ? [{ file }] : [] })
        if (files.length) { event.preventDefault(); void addImages(files) }
        else if (!event.clipboardData.getData('text/plain') && getRuntimeHostServices().readClipboardImage) {
          event.preventDefault(); void getRuntimeHostServices().readClipboardImage!().then(file => { if (file) return addImages([{ file }]) }).catch(reason => setError(String(reason)))
        }
      }} />
    {(!allowed || error) && <p role="alert" className="mt-1 text-xs text-[var(--color-status-danger)]">{error || 'This message can no longer be edited because a tool was called.'}</p>}
    <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={event => { void addImages([...event.target.files ?? []].map(file => ({ file }))); event.target.value = '' }} />
    <div className="mt-2 flex items-center justify-end gap-2">
      <IconButton variant="ghost" size="compact" className="mr-auto" disabled={busy} label="Add images" onClick={() => {
        const choose = getRuntimeHostServices().chooseAttachments
        if (choose) void choose().then(files => { if (files) return addImages(files) }).catch(reason => setError(String(reason)))
        else input.current?.click()
      }}><ImagePlus size={15} /></IconButton>
      <Button size="compact" disabled={sending} onClick={onCancel}>Cancel</Button>
      <Button variant="primary" size="compact" disabled={busy || !allowed} onClick={() => { void submit() }}>{busy ? 'Sending…' : 'Send'}</Button>
    </div>
  </div>
}
