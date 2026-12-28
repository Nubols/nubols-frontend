import { runtimeTransport } from './api'

/** Phones that use this computer's runtime over Tailscale. */
export interface PhoneAccess {
  on: boolean
  /** The address is up: a phone can connect. */
  ready: boolean
  /** What is missing, with the page that fixes it when there is one. */
  problem: { code: string; message: string; url: string } | null
  phones: { id: string; name: string; added: number; seen: number }[]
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
export const removePhone = (id: string) => ask<PhoneAccess>(`/phones/${id}`, 'DELETE')
