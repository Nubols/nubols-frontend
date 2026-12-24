export type ToolPolicy = '' | 'allow' | 'ask' | 'deny'
export type ToolPolicies = Record<string, ToolPolicy>

/** The policy shown for a tool: one that is denied is as unavailable as one left out. */
export const shownPolicy = (policy?: string): '' | 'allow' | 'ask' => policy === 'allow' || policy === 'ask' ? policy : ''

/**
 * What the Default agent gives without a tool list of its own. Its shell tools
 * ask before commands off the safe list, whatever mode it is in now.
 */
export function ordinaryPolicies(offered: Record<string, string>): ToolPolicies {
  return Object.fromEntries(Object.keys(offered).map(name => [name, name === 'bash' || name === 'terminal' ? 'ask' : 'allow']))
}

/**
 * Changes one tool. A list replaces the Default agent's ordinary tools as a
 * whole, so its first change writes them all down, and a tool turned off there
 * is denied by name: an empty list would mean the ordinary tools again.
 */
export function withToolPolicy(tools: ToolPolicies, name: string, policy: ToolPolicy, ordinary?: ToolPolicies): ToolPolicies {
  if (!ordinary) return { ...tools, [name]: policy }
  return { ...(Object.keys(tools).length ? tools : ordinary), [name]: policy || 'deny' }
}
