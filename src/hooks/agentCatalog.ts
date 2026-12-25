import { createContext } from 'react'
import type { AgentInfo } from '#nubols/lib/api'

/** The runtime's agents, for the icons of the chats that use them. */
export const AgentCatalogContext = createContext<AgentInfo[]>([])
