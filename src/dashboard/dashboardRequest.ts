import { createContext } from 'react'
import type { SettingsMachine } from '../components/workspace/SettingsMachines'

/**
 * Counts the times the workspace asked its dashboard to open on Usage; 0 when
 * it was opened by its own entry. A context, so hosts need not pass it along.
 */
export const UsageRequestContext = createContext(0)

/** The machines the workspace lists, for a dashboard that shows all of them. */
export const DashboardMachinesContext = createContext<{ machines: SettingsMachine[]; current: string } | null>(null)
