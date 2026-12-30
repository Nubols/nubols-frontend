import { createContext } from 'react'

/** On phones the sidebar is a drawer behind the page. */
export const SidebarDrawerContext = createContext<{ phone: boolean; open: boolean; setOpen: (open: boolean) => void }>({ phone: false, open: false, setOpen: () => {} })
