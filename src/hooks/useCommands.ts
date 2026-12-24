import { useEffect, useState } from 'react'
import { fetchCommands, type RuntimeCommand } from '#nubols/lib/api'

const NONE: RuntimeCommand[] = []

/** The runtime's commands; asked for once per runtime and only when `wanted`. */
export function useCommands(wanted = true): RuntimeCommand[] {
  const [commands, setCommands] = useState(NONE)
  useEffect(() => {
    if (!wanted) return
    let live = true
    fetchCommands().then(list => { if (live) setCommands(list) }, () => {})
    return () => { live = false }
  }, [wanted])
  return commands
}
