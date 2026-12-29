import type { TuneValue } from './tune.js'
export const names: Record<string, string>
export function profile(id: string): {
  group: string
  store: 'launch' | 'settings'
  patch: Record<string, TuneValue>
}
export function levels(peak?: number): number[]
export function issues(s: object, l: object, hdr: object | null | undefined, gpu?: string | null): string[]
export function split(c: object): [number | null, number | null, string]
