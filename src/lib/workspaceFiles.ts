import { downloadWorkspaceFile, runtimeTransport } from './api'
import type { RuntimeTransport } from '../runtime/transport'
import { getRuntimeHostServices } from '../runtime/hostServices'

const IMAGE = /\.(png|jpe?g|webp|gif|avif|bmp|ico|svg)$/i
/** Whether a file shows as a picture. */
export const isImagePath = (path: string) => IMAGE.test(path)

/** Larger pictures are only downloaded, never shown. */
const LARGEST_IMAGE = 20 * 1024 * 1024
const FRESH_MS = 10_000
const KEPT = 40

// Pictures read lately, so scrolling back or reopening a chat shows them at once.
const images = new Map<string, { transport: RuntimeTransport; read: number; blob: Promise<Blob>; ready?: Blob }>()

export function readWorkspaceImage(path: string, fresh = false): Promise<Blob> {
  const transport = runtimeTransport()
  const known = images.get(path)
  if (!fresh && known && known.transport === transport && Date.now() - known.read < FRESH_MS) return known.blob
  const entry = { transport, read: Date.now(), blob: downloadWorkspaceFile(path, LARGEST_IMAGE) } as { transport: RuntimeTransport; read: number; blob: Promise<Blob>; ready?: Blob }
  entry.blob.then(blob => { entry.ready = blob }, () => { if (images.get(path) === entry) images.delete(path) })
  images.delete(path)
  images.set(path, entry)
  for (const oldest of images.keys()) {
    if (images.size <= KEPT) break
    images.delete(oldest)
  }
  return entry.blob
}

/** The picture as last read, to show while it is read again. */
export function knownWorkspaceImage(path: string): Blob | undefined {
  const known = images.get(path)
  return known?.transport === runtimeTransport() ? known.ready : undefined
}

/** Saves bytes to the user's computer: the app asks where, a browser downloads. */
export async function saveToComputer(blob: Blob, name: string): Promise<void> {
  const save = getRuntimeHostServices().saveFile
  if (save) return save(name, blob)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Copies a picture. Browsers only take PNG, so others are drawn again as one. */
export async function copyImage(source: Blob): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': source.type === 'image/png' ? source : asPng(source) })])
}

async function asPng(source: Blob): Promise<Blob> {
  const url = URL.createObjectURL(source)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth || 512
    canvas.height = image.naturalHeight || 512
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not copy this image.')), 'image/png'))
  } finally { URL.revokeObjectURL(url) }
}

type Renamed = (from: string, to: string) => void
const listeners = new Set<Renamed>()
export function onWorkspaceRename(listener: Renamed): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function announceWorkspaceRename(from: string, to: string): void {
  images.delete(from)
  images.delete(to)
  for (const listener of listeners) listener(from, to)
}
/** Where a path is after a rename of it or of a folder above it. */
export const renamedPath = (path: string, from: string, to: string) =>
  path === from ? to : path.startsWith(`${from}/`) ? to + path.slice(from.length) : path

const EXTENSION = 'png|jpe?g|webp|gif|avif|bmp|svg'
// No lookbehind: older iPhones cannot read one.
const BARE = new RegExp(`(?:^|[\\s("'*_|])((?:file:\\/\\/)?[^\\s"'\`()<>[\\]*|,;]+\\.(?:${EXTENSION}))(?=$|[\\s)"'*_|.,;:!?])`, 'gi')

/** The pictures a reply names, as written: in links, in \`code\`, or plainly in the text. */
export function mentionedImages(markdown: string): string[] {
  const text = markdown.replace(/^( *)(```|~~~)[\s\S]*?(?:^ *\2|$(?![\s\S]))/gm, '')
  const found: string[] = []
  const rest = text
    // ![shown](in.place)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]\((?:<([^>]+)>|([^)\s]+))[^)]*\)/g, (_, quoted?: string, plain?: string) => { found.push(quoted ?? plain ?? ''); return ' ' })
    .replace(/`([^`\n]+)`/g, (_, code: string) => { found.push(code.trim()); return ' ' })
  found.push(...Array.from(rest.matchAll(BARE), match => match[1]))
  return [...new Set(found.filter(name => isImagePath(name) && (/^file:/i.test(name) || !/^[a-z][a-z0-9+.-]*:/i.test(name))))]
}

/** Whether `code` in a reply reads as a file or folder rather than an expression. */
export const looksLikePath = (text: string) =>
  text.length < 300 && !/[\s(){}<>$*?=;,"'|&!]/.test(text) && !/^(-|@|https?:|\.+$|\/+$)/.test(text)
  && (/[^/]\/[^/]|^[./~]*\/[^/]/.test(text) || /[^.]\.[a-z][a-z0-9]{0,7}(:\d+){0,2}$/i.test(text))
