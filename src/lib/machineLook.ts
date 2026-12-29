import { useEffect, useSyncExternalStore } from 'react'
import type { RuntimeTransport } from '#nubols/runtime/transport'
import { fetchPhoneAccess, saveComputerLook, type PhoneAccess } from './phoneAccess'

/** How a machine is shown: names from the icon picker. Empty for the usual icon. */
export interface MachineLook { icon?: string; color?: string }
type Preferences = Pick<Storage, 'getItem' | 'setItem'>

const watchers = new Set<() => void>()
const watch = (changed: () => void) => { watchers.add(changed); return () => { watchers.delete(changed) } }
let version = 0
const changed = () => { version++; for (const tell of watchers) tell() }

const LOOK_KEY = 'nubols.machine-look.v1'
const word = (value: unknown) => typeof value === 'string' ? value : ''

/** The icon this device keeps for a machine that cannot keep its own. */
export function readMachineLook(preferences: Preferences): MachineLook {
  try {
    const kept = JSON.parse(preferences.getItem(LOOK_KEY) ?? 'null') as MachineLook | null
    return { icon: word(kept?.icon), color: word(kept?.color) }
  } catch { return {} }
}
export function saveMachineLook(preferences: Preferences, look: MachineLook) {
  preferences.setItem(LOOK_KEY, JSON.stringify(look))
  changed()
}
/** Draws again when a kept icon changes. */
export const useMachineLooks = () => useSyncExternalStore(watch, () => version)

// This computer's own name and icon: its runtime keeps them. Remembered here
// too, so the app does not start with another name.
export interface OwnMachine extends MachineLook { name: string }
const OWN_KEY = 'nubols.own-machine.v1'
let own: OwnMachine | null = null
function readOwn(): OwnMachine {
  if (own) return own
  try {
    const kept = JSON.parse(localStorage.getItem(OWN_KEY) ?? 'null') as OwnMachine | null
    own = { name: word(kept?.name), icon: word(kept?.icon), color: word(kept?.color) }
  } catch { own = { name: '' } }
  return own
}
/** What the runtime of this computer says about it. */
export function rememberOwnMachine(access: PhoneAccess) {
  if (access.name === undefined) return
  const next = { name: access.name, icon: word(access.icon), color: word(access.color) }
  if (JSON.stringify(next) === JSON.stringify(readOwn())) return
  own = next
  try { localStorage.setItem(OWN_KEY, JSON.stringify(next)) } catch { /* asked again next time */ }
  changed()
}
/** This computer's name (empty until it has one) and icon, from its own runtime. */
export function useOwnMachine(transport: RuntimeTransport | null): OwnMachine {
  useEffect(() => {
    if (transport) void fetchPhoneAccess(transport).then(rememberOwnMachine).catch(() => { /* what is remembered stays */ })
  }, [transport])
  return useSyncExternalStore(watch, readOwn)
}
export async function saveOwnLook(look: MachineLook, transport?: RuntimeTransport) {
  rememberOwnMachine(await saveComputerLook(look, transport))
}
