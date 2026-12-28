import { runtimeTransport } from './api'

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
}

async function ask<T>(path = '', method = 'GET', body?: unknown): Promise<T> {
  const response = await runtimeTransport().request(`/phone-access${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
  })
  const answer = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok || !answer) throw new Error(answer?.error ?? `The runtime answered ${response.status}.`)
  return answer
}

export const fetchPhoneAccess = () => ask<PhoneAccess>()
export const setPhoneAccess = (on: boolean) => ask<PhoneAccess>('', 'PUT', { on })
export const createPhoneCode = () => ask<{ link: string; seconds: number }>('/code', 'POST')
export const answerPhone = (number: string, accept: boolean) => ask<PhoneAccess>('/answer', 'POST', { number, accept })
export const changePhone = (id: string, change: Partial<Pick<Phone, 'level' | 'sessions'>>) => ask<PhoneAccess>(`/phones/${id}`, 'PUT', change)
export const removePhone = (id: string) => ask<PhoneAccess>(`/phones/${id}`, 'DELETE')
