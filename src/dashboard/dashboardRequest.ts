import { createContext } from 'react'

/**
 * Counts the times the workspace asked its dashboard to open on Usage; 0 when
 * it was opened by its own entry. A context, so hosts need not pass it along.
 */
export const UsageRequestContext = createContext(0)
