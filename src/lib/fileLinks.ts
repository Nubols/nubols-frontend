import { createContext } from 'react'

/**
 * Opens a link from a reply as a workspace file when it is one, returning
 * true; a Web link returns false and opens as usual. Without a workspace
 * (as in a static preview) every link is a Web link.
 */
export const FileLinkContext = createContext<((href: string) => boolean) | null>(null)
