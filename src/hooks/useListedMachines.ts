import { useState } from 'react'
import type { SettingsMachine } from '#nubols/components/workspace/SettingsMachines'

/**
 * The same list until a machine is added, removed, renamed or reached another
 * way: hosts make a new one on every render, which must not ask them again.
 * Icons may be out of date in it.
 */
export function useListedMachines(machines: SettingsMachine[]): SettingsMachine[] {
  const [kept, setKept] = useState(machines)
  const same = kept.length === machines.length && kept.every((item, index) =>
    item.id === machines[index].id && item.label === machines[index].label && item.transport === machines[index].transport)
  if (same) return kept
  setKept(machines)
  return machines
}
