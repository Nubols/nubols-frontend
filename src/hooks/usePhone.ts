import { useMediaQuery } from './useMediaQuery'

/** The phone layout, as Tailwind's `max-sm`. Everything that differs on phones asks this or uses `max-sm`. */
export const PHONE_QUERY = '(max-width: 639px)'
export const usePhone = () => useMediaQuery(PHONE_QUERY)

/** Too narrow for a sidebar beside the chat: the tools cover it and, in a desktop window, so does the left sidebar. */
export const NARROW_QUERY = '(max-width: 879px)'
