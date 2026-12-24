import { defaultUrlTransform } from 'react-markdown'
import { createContext } from 'react'

/**
 * Opens a link from a reply as a workspace file when it is one, returning
 * true; a Web link returns false and opens as usual. Without a workspace
 * (as in a static preview) every link is a Web link.
 */
export const FileLinkContext = createContext<((href: string) => boolean) | null>(null)

/** The workspace path a link or name in a reply points at, or null. */
export const WorkspacePathContext = createContext<((written: string) => string | null) | null>(null)

// "file:///abs/path" and "src/app.ts:42" read to react-markdown's defaultUrlTransform
// as disallowed/unknown schemes and get stripped to "" (which navigates to the current page).
export const keepFileLinks = (url: string) =>
  /^file:\/\//i.test(url) || /^[\w.~/-]+(:\d+){1,2}$/.test(url) ? url : defaultUrlTransform(url)

/** The id GitHub gives a heading, which a document's own `#links` point at. */
export const headingSlug = (text: string) =>
  text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')

/** What the Files panel should open; a new id asks again. */
export interface FileOpenRequest {
  id: number
  path: string
  /** Also shows it in the file list, opening the folders above it. */
  reveal?: 'file' | 'directory'
}
