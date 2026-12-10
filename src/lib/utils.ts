import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// The UI type scale (index.css) adds text-ui-* font sizes. Without them
// tailwind-merge reads `text-ui-sm` as a color and drops it when a real color
// such as `text-white/60` follows.
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ['ui-2xs', 'ui-xs', 'ui-sm', 'ui-md', 'ui-lg', 'ui-xl'] } },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
