import { createContext, type RefObject } from 'react'
import type { SwipedDrawer } from '#nubols/lib/drawerSwipe'

/** On phones the sidebar is a drawer behind the page. */
export interface SidebarDrawer {
  phone: boolean
  open: boolean
  /** `still` changes to the page at once, without sliding it. */
  setOpen: (open: boolean, still?: boolean) => void
  /** What a swipe to the left opens, where there is something. */
  rightRef: RefObject<SwipedDrawer | null>
}
export const SidebarDrawerContext = createContext<SidebarDrawer>({ phone: false, open: false, setOpen: () => {}, rightRef: { current: null } })
