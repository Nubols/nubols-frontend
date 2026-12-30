import { createContext } from 'react'

/** Where a DocumentLayout inside puts its settings: the page's side panel. Without one they stay beside or below the document. */
export const DocumentAsideContext = createContext<HTMLElement | null>(null)
