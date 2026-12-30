import { createContext, type RefObject } from 'react'
import type { SwipedDrawer } from '#nubols/lib/drawerSwipe'

/** On phones the sidebar is a drawer behind the page. */
export interface SidebarDrawer {
  phone: boolean
  /** A narrow desktop window: the sidebar stays as icons and opens over the page. */
  narrow: boolean
  open: boolean
  /** `still` changes to the page at once, without sliding it. */
  setOpen: (open: boolean, still?: boolean) => void
  /** What a swipe to the left opens, where there is something. */
  rightRef: RefObject<SwipedDrawer | null>
  /** A page opened over this one: the sidebar's button and swipe go back from it. */
  setBack: (back: PageBack | null) => void
}
export interface PageBack { label: string; go: () => void; drawer: SwipedDrawer }
export const SidebarDrawerContext = createContext<SidebarDrawer>({ phone: false, narrow: false, open: false, setOpen: () => {}, rightRef: { current: null }, setBack: () => {} })
