import type { RuntimeTransport } from '#nubols/runtime/transport'
import { runtimeTransport } from './api'
import { recall, remember } from './remembered'

/** view: reads. ask: writes, and actions wait for this computer. full: as at this computer. */
export type PhoneLevel = 'view' | 'ask' | 'full'

export interface Phone {
  id: string
  name: string
  added: number
  seen: number
  level: PhoneLevel
  /** The sessions it sees; null for all of them. */
  sessions: string[] | null
  /** It opens shells here, which run anything whatever the rest says. Missing from runtimes without this choice. */
  terminal?: boolean
}

/** Phones that use this computer's runtime over Tailscale. */
export interface PhoneAccess {
  on: boolean
  /** The address is up: a phone can connect. */
  ready: boolean
  /** What is missing, with the page that fixes it when there is one. */
  problem: { code: string; message: string; url: string } | null
  phones: Phone[]
  /** A phone that used the code and waits for an answer here. */
  request: { name: string; number: string } | null
  /** The owner's Cloud account lists this computer; a device there asks without a code. */
  account?: boolean
  /** Its address in the owner's network, once ready. */
  host?: string
  /** What its owner calls this computer; empty for its Tailscale name. */
  name?: string
  /** The icon and color its owner chose, by name; empty for the usual ones. */
  icon?: string
  color?: string
}

/** It can run any command here: by approving what it asks an agent for, or in a shell. */
export const runsAnything = (phone: Pick<Phone, 'level' | 'terminal'>) => phone.level === 'full' || Boolean(phone.terminal)

/** The Cloud account the host app is signed in to. */
export interface PhoneAccount {
  signedIn: boolean
  /** Lists this address, with the computer's name, in the account; null takes the computer off it. */
  share: (host: string | null, name: string) => Promise<void>
}

/** The address the account should list: undefined while that is not known yet. */
export function sharedHost(access: PhoneAccess): string | null | undefined {
  if (!access.on || !access.account) return null
  return access.host || undefined
}

const ACCESS_KEY = 'phone-access'
const isAccess = (value: unknown): value is PhoneAccess => typeof value === 'object' && value !== null && 'on' in value && 'phones' in value
/** The last answer of this runtime, for a page to start from while it asks again. */
export const lastPhoneAccess = (owner = runtimeTransport()) => recall(owner, ACCESS_KEY, isAccess) ?? null

/** `owner`: this computer's runtime, when another machine is the one in use. */
async function ask<T>(owner = runtimeTransport(), path = '', method = 'GET', body?: unknown): Promise<T> {
  const response = await owner.request(`/phone-access${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
  })
  const answer = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok || !answer) throw new Error(answer?.error ?? `The runtime answered ${response.status}.`)
  if (isAccess(answer)) remember(owner, ACCESS_KEY, answer)
  return answer
}

export const fetchPhoneAccess = (owner?: RuntimeTransport) => ask<PhoneAccess>(owner)
/** With `account`, one switch does both: the owner's Cloud account lists it too. */
export const setPhoneAccess = (on: boolean, account = false, owner?: RuntimeTransport) => ask<PhoneAccess>(owner, '', 'PUT', { on, ...(on && account ? { account } : {}) })
export const setPhoneAccount = (account: boolean, owner?: RuntimeTransport) => ask<PhoneAccess>(owner, '', 'PUT', { account })
/** Names this computer for the owner's other devices, and in their account when it is listed there. */
export async function nameComputer(name: string, account?: PhoneAccount, owner?: RuntimeTransport): Promise<PhoneAccess> {
  const access = await ask<PhoneAccess>(owner, '', 'PUT', { name })
  const host = sharedHost(access)
  if (host && account?.signedIn) await account.share(host, access.name ?? '')
  return access
}
export const saveComputerLook = ({ icon, color }: { icon?: string; color?: string }, owner?: RuntimeTransport) => ask<PhoneAccess>(owner, '', 'PUT', { icon: icon ?? '', color: color ?? '' })
export const createPhoneCode = (owner?: RuntimeTransport) => ask<{ link: string; seconds: number }>(owner, '/code', 'POST')
export const answerPhone = (number: string, accept: boolean, owner?: RuntimeTransport) => ask<PhoneAccess>(owner, '/answer', 'POST', { number, accept })
export const changePhone = (id: string, change: Partial<Pick<Phone, 'name' | 'level' | 'sessions' | 'terminal'>>, owner?: RuntimeTransport) => ask<PhoneAccess>(owner, `/phones/${id}`, 'PUT', change)
export const removePhone = (id: string, owner?: RuntimeTransport) => ask<PhoneAccess>(owner, `/phones/${id}`, 'DELETE')
