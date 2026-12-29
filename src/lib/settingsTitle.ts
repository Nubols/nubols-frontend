import { createContext, type ReactNode } from 'react'

/** Shown beside a settings page's title: whose settings it shows, when there is a choice. */
export const SettingsTitleContext = createContext<ReactNode>(null)
