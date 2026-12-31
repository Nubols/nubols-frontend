import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ClipboardPaste, Copy, Download, ExternalLink, FileX, FolderOpen, FolderSearch, Image as ImageIcon, Link, Pencil, Scissors, TextSelect } from 'lucide-react'
import { Button } from '../ui/button'
import { fieldControlVariants } from '../ui/form-variants'
import { HoverMenu, type HoverMenuItem } from '../ui/hover-menu'
import { Popover, PopoverAnchor, PopoverContent } from '../ui/popover'
import { pathOnComputer, downloadWorkspaceFile, fetchWorkspaceFiles, renameWorkspaceEntry } from '#nubols/lib/api'
import { registerContextMenu } from '#nubols/lib/contextMenu'
import { openExternalUrl } from '#nubols/lib/externalLink'
import { announceWorkspaceRename, copyImage, isImagePath, readWorkspaceImage, saveToComputer } from '#nubols/lib/workspaceFiles'
import { DEFAULT_WORKSPACE_ROOT, resolveWorkspaceDirectory } from '#nubols/lib/workspacePath'
import { getRuntimeHostServices } from '#nubols/runtime/hostServices'

/** A touch held this long without moving opens a file's menu. */
const LONG_PRESS_MS = 450

interface Press { timer: number; x: number; y: number; opened: boolean }

interface WorkspaceEntry {
  /** Inside the workspace, or null for a file outside it. */
  path: string | null
  fullPath: string
  name: string
  directory: boolean
  /** Already in the Files panel's own list. */
  listed: boolean
  /** Named in a reply: it may not exist. */
  mentioned: boolean
}
interface OpenMenu { id: number; x: number; y: number; items?: HoverMenuItem[]; entry?: WorkspaceEntry; missing?: boolean; renaming?: boolean; error?: string }

const reason = (error: unknown) => error instanceof Error ? error.message : String(error)

/**
 * The app's right-click menu, drawn like the session list's. Anything marked
 * with `data-file-path` gets the file menu, also by holding it on a touch
 * screen; other views open theirs with openContextMenu. In a native app it also
 * replaces the web view's own menu for text, fields, links and pictures; Shift
 * and right-click still opens that one.
 */
export function ContextMenuHost({ workspaceRoot, chatFolder, onShowFile }: {
  workspaceRoot?: string
  chatFolder?: string
  /** Shows a file or folder in the Files panel. */
  onShowFile: (path: string, directory: boolean) => void
}) {
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const [open, setOpen] = useState(false)
  const lastId = useRef(0)
  const root = workspaceRoot || DEFAULT_WORKSPACE_ROOT

  const show = useCallback((next: Omit<OpenMenu, 'id'>) => {
    const id = ++lastId.current
    setMenu({ id, ...next })
    setOpen(true)
    // A name in a reply can be wrong or old, and does not say it is a folder.
    const entry = next.entry
    if (!entry?.path || !entry.mentioned) return
    const slash = entry.path.lastIndexOf('/')
    void fetchWorkspaceFiles(slash < 0 ? '.' : entry.path.slice(0, slash)).then(entries => entries.find(item => item.path === entry.path), () => undefined)
      .then(found => setMenu(current => current?.id !== id ? current
        : { ...current, missing: !found, entry: { ...entry, directory: found?.type === 'directory' } }))
  }, [])
  const fail = useCallback((error: unknown) => {
    setMenu(current => current && { ...current, error: reason(error) })
    setOpen(true)
  }, [])

  useEffect(() => registerContextMenu(request => show(request)), [show])

  useEffect(() => {
    const entryAt = (target: EventTarget | null): WorkspaceEntry | null => {
      const element = target instanceof Element ? target.closest<HTMLElement>('[data-file-path]') : null
      const written = element?.dataset.filePath
      if (!element || !written) return null
      let path: string | null = null
      let fullPath = written
      try {
        const resolved = resolveWorkspaceDirectory(written, root)
        path = resolved.relativePath === '.' ? null : resolved.relativePath
        fullPath = resolved.absolutePath
      } catch { /* outside the workspace */ }
      return {
        path, fullPath, name: fullPath.split('/').at(-1) || fullPath,
        directory: element.dataset.fileKind === 'directory',
        listed: element.dataset.fileListed !== undefined,
        mentioned: element.dataset.fileMention !== undefined,
      }
    }
    let press: Press | null = null
    const release = () => { if (press) window.clearTimeout(press.timer) }
    const down = (event: PointerEvent) => {
      release()
      press = null
      if (event.pointerType === 'mouse') return
      const entry = entryAt(event.target)
      if (!entry) return
      const started: Press = press = {
        x: event.clientX, y: event.clientY, opened: false,
        timer: window.setTimeout(() => {
          started.opened = true
          show({ x: started.x, y: started.y, entry })
          navigator.vibrate?.(8)
        }, LONG_PRESS_MS),
      }
    }
    const move = (event: PointerEvent) => {
      if (press && !press.opened && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) release()
    }
    // The touch that opened the menu does not also open the file.
    const click = (event: MouseEvent) => {
      if (!press?.opened) return
      press = null
      event.preventDefault()
      event.stopPropagation()
    }
    const context = (event: MouseEvent) => {
      if (event.defaultPrevented || event.shiftKey) return
      if (press?.opened) { event.preventDefault(); return }
      const entry = entryAt(event.target)
      // On selected text the menu is about the text.
      const selection = window.getSelection()
      const onSelection = Boolean(entry?.mentioned && selection?.toString() && event.target instanceof Node && selection.containsNode(event.target, true))
      if (entry && !onSelection) {
        release()
        event.preventDefault()
        show({ x: event.clientX, y: event.clientY, entry })
        return
      }
      if (!getRuntimeHostServices().replaceContextMenu) return
      event.preventDefault()
      const items = pageItems(event.target, fail)
      if (items.length > 0) show({ x: event.clientX, y: event.clientY, items })
      else setOpen(false)
    }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('pointermove', move, true)
    document.addEventListener('pointerup', release, true)
    document.addEventListener('pointercancel', release, true)
    document.addEventListener('click', click, true)
    document.addEventListener('contextmenu', context)
    return () => {
      release()
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('pointermove', move, true)
      document.removeEventListener('pointerup', release, true)
      document.removeEventListener('pointercancel', release, true)
      document.removeEventListener('click', click, true)
      document.removeEventListener('contextmenu', context)
    }
  }, [root, show, fail])

  // An open dialog must not take a press in the menu for one outside it.
  const contain = useCallback((node: HTMLDivElement | null) => {
    node?.addEventListener('pointerdown', event => event.stopPropagation())
    // Focus and the selection stay where they are: the menu acts on them.
    node?.addEventListener('mousedown', event => { if (!(event.target instanceof HTMLInputElement)) event.preventDefault() })
  }, [])

  const items = menu?.items ?? (menu?.entry
    ? entryItems(menu.entry, Boolean(menu.missing), { root, chatFolder, fail, onShowFile, rename: () => {
        // After the menu's own close.
        window.setTimeout(() => { setMenu(current => current && { ...current, renaming: true }); setOpen(true) })
      } })
    : [])
  return (
    <Popover open={open && menu !== null} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <span aria-hidden="true" className="pointer-events-none fixed size-0" style={{ left: menu?.x ?? 0, top: menu?.y ?? 0 }} />
      </PopoverAnchor>
      {menu && (
        <PopoverContent key={`${menu.id}:${Boolean(menu.renaming)}`} ref={contain} side="bottom" align="start" sideOffset={2} collisionPadding={8}
          data-context-menu className="max-w-[min(20rem,calc(100vw-1rem))]" onContextMenu={event => event.preventDefault()}
          onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}>
          {menu.error ? <p role="alert" className="px-2 py-1.5 text-xs leading-5 text-[var(--color-status-danger)]">{menu.error}</p>
            : menu.renaming && menu.entry?.path ? <RenameEntry entry={menu.entry} path={menu.entry.path} onDone={() => setOpen(false)} />
              : <HoverMenu items={items} onDone={() => setOpen(false)} />}
        </PopoverContent>
      )}
    </Popover>
  )
}

function RenameEntry({ entry, path, onDone }: { entry: WorkspaceEntry; path: string; onDone: () => void }) {
  const [name, setName] = useState(entry.name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const field = useCallback((input: HTMLInputElement | null) => {
    if (!input) return
    // The name without its extension, which rarely changes.
    const dot = entry.directory ? -1 : entry.name.lastIndexOf('.')
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(0, dot > 0 ? dot : entry.name.length) })
  }, [entry])
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const next = name.trim()
    if (busy || !next) return
    if (next === entry.name) { onDone(); return }
    setBusy(true)
    setError('')
    try {
      announceWorkspaceRename(path, await renameWorkspaceEntry(path, next))
      onDone()
    } catch (failure) { setError(reason(failure)); setBusy(false) }
  }
  return (
    <form onSubmit={event => { void submit(event) }} className="w-64 max-w-full p-1">
      <input ref={field} aria-label={`New name for ${entry.name}`} value={name} onChange={event => { setName(event.target.value); setError('') }}
        spellCheck={false} autoComplete="off" autoCapitalize="off" className={fieldControlVariants({ size: 'default' })} />
      {error && <p role="alert" className="px-1 pt-1.5 text-ui-xs leading-5 text-[var(--color-status-danger)]">{error}</p>}
      <div className="mt-2 flex justify-end gap-1.5">
        <Button size="compact" type="button" onClick={onDone}>Cancel</Button>
        <Button size="compact" type="submit" variant="primary" disabled={busy || !name.trim()}>Rename</Button>
      </div>
    </form>
  )
}

const copyText = (text: string) => navigator.clipboard.writeText(text)

function entryItems(entry: WorkspaceEntry, missing: boolean, { root, chatFolder, fail, onShowFile, rename }: {
  root: string
  chatFolder?: string
  fail: (error: unknown) => void
  onShowFile: (path: string, directory: boolean) => void
  rename: () => void
}): HoverMenuItem[] {
  const { path, fullPath, name, directory } = entry
  const host = getRuntimeHostServices()
  // From the chat's folder, as commands there would name it; else from the workspace.
  let relative = path
  if (path && chatFolder && chatFolder !== '.') {
    try {
      const folder = resolveWorkspaceDirectory(chatFolder, root).absolutePath
      if (fullPath.startsWith(`${folder}/`)) relative = fullPath.slice(folder.length + 1)
    } catch { /* the chat runs outside the workspace */ }
  }
  const copies: HoverMenuItem[] = [
    ...(relative ? [{ label: 'Copy relative path', icon: <Copy size={14} />, onSelect: () => { void copyText(relative).catch(fail) } }] : []),
    { label: 'Copy full path', icon: <Copy size={14} />, onSelect: () => { void copyText(fullPath).catch(fail) } },
  ]
  if (missing) return [...copies, { label: 'File not found', icon: <FileX size={14} />, disabled: true, separated: true }]
  const reveal = host.revealFile
  return [
    ...copies,
    ...(path && !directory && isImagePath(path) ? [{ label: 'Copy image', icon: <ImageIcon size={14} />, onSelect: () => { void readWorkspaceImage(path).then(copyImage).catch(fail) } }] : []),
    ...(path ? [{ label: 'Rename', icon: <Pencil size={14} />, separated: true, onSelect: rename }] : []),
    ...(path && !entry.listed ? [{ label: 'Show in Files', icon: <FolderOpen size={14} />, onSelect: () => onShowFile(path, directory) }] : []),
    ...(reveal ? [{ label: `Show in ${host.fileManagerName ?? 'file manager'}`, icon: <FolderSearch size={14} />, onSelect: () => { void reveal(pathOnComputer(fullPath)).catch(fail) } }]
      // Without a local file manager, the file is on another computer.
      : path && !directory ? [{ label: 'Download', icon: <Download size={14} />, onSelect: () => { void downloadWorkspaceFile(path).then(blob => saveToComputer(blob, name)).catch(fail) } }] : []),
  ]
}

/** Offers a paste to the element's own handling; true when it took it. */
function pasteInto(element: HTMLElement, text: string): boolean {
  const clipboardData = new DataTransfer()
  if (text) clipboardData.setData('text/plain', text)
  element.focus()
  return !element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
}

const typesText = (input: HTMLInputElement) => !['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit'].includes(input.type)

/** What the web view's own menu would offer here, for native apps. */
function pageItems(target: EventTarget | null, fail: (error: unknown) => void): HoverMenuItem[] {
  if (!(target instanceof Element)) return []
  const read = getRuntimeHostServices().readClipboardText
  const terminal = target.closest('.xterm')?.querySelector('textarea')
  if (terminal) {
    // xterm.js puts its selection there for the menu, and takes a paste like the keyboard's.
    const chosen = terminal.value
    return [
      { label: 'Copy', icon: <Copy size={14} />, disabled: !chosen, onSelect: () => { void copyText(chosen).catch(fail) } },
      ...(read ? [{ label: 'Paste', icon: <ClipboardPaste size={14} />, onSelect: () => { void read().then(text => { if (text) pasteInto(terminal, text) }).catch(fail) } }] : []),
    ]
  }
  const field = target.closest<HTMLElement>('input, textarea, [contenteditable="true"]')
  const selected = window.getSelection()?.toString() ?? ''
  if (field && !(field instanceof HTMLInputElement && !typesText(field))) {
    const plain = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    const chosen = plain ? field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0) : selected
    const secret = field instanceof HTMLInputElement && field.type === 'password'
    const locked = plain && (field.readOnly || field.disabled)
    // As if typed, so the field's own handling and undo keep working.
    const edit = (command: 'cut' | 'copy' | 'insertText' | 'selectAll', text?: string) => { field.focus(); document.execCommand(command, false, text) }
    return [
      ...(locked ? [] : [{ label: 'Cut', icon: <Scissors size={14} />, disabled: !chosen || secret, onSelect: () => edit('cut') }]),
      { label: 'Copy', icon: <Copy size={14} />, disabled: !chosen || secret, onSelect: () => edit('copy') },
      ...(locked || !read ? [] : [{ label: 'Paste', icon: <ClipboardPaste size={14} />, onSelect: () => { void read().then(text => { if (!pasteInto(field, text) && text) edit('insertText', text) }).catch(fail) } }]),
      { label: 'Select all', icon: <TextSelect size={14} />, separated: true, onSelect: () => {
        // The code editor only draws part of a long file, so it selects by its own shortcut.
        const mac = /Mac/.test(navigator.platform)
        field.focus()
        if (field.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', ctrlKey: !mac, metaKey: mac, bubbles: true, cancelable: true }))) edit('selectAll')
      } },
    ]
  }
  const items: HoverMenuItem[] = selected ? [{ label: 'Copy', icon: <Copy size={14} />, onSelect: () => { void copyText(selected).catch(fail) } }] : []
  const link = target.closest<HTMLAnchorElement>('a[href]')
  if (link && /^(https?|mailto):/i.test(link.href)) {
    items.push(
      { label: 'Open link', icon: <ExternalLink size={14} />, onSelect: () => { void openExternalUrl(link.href).catch(fail) } },
      { label: 'Copy link', icon: <Link size={14} />, onSelect: () => { void copyText(link.href).catch(fail) } },
    )
  }
  const picture = target.closest('button, a')?.querySelector<HTMLImageElement>('img[data-image-preview]') ?? (target instanceof HTMLImageElement ? target : null)
  if (picture?.dataset.imagePreview !== undefined && /^(blob|data):/.test(picture.src)) {
    const source = () => fetch(picture.src).then(response => response.blob())
    items.push(
      { label: 'Copy image', icon: <ImageIcon size={14} />, onSelect: () => { void source().then(copyImage).catch(fail) } },
      { label: 'Save image', icon: <Download size={14} />, onSelect: () => { void source().then(blob => saveToComputer(blob, imageName(picture.alt, blob.type))).catch(fail) } },
    )
  }
  return items
}

function imageName(label: string, type: string): string {
  const name = label.replace(/^\[|\]$/g, '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'image'
  return isImagePath(name) ? name : `${name}.${type.split('/')[1]?.replace('jpeg', 'jpg').replace('svg+xml', 'svg') || 'png'}`
}
