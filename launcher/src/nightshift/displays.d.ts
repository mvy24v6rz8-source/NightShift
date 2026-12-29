export interface DisplayFacts {
  name: string
  width: number
  height: number
  refreshHz: number
  maxRefreshHz: number
  primary: boolean
}
export interface DisplayCheck {
  id: 'ns-main-display' | 'ns-refresh'
  title: string
  status: 'ok' | 'warn' | 'info'
  detail: string
}
export function mainDisplayOf(displays: DisplayFacts[] | null | undefined): { width: number; height: number; refreshHz: number } | null
export function displayChecks(displays: DisplayFacts[] | null | undefined): DisplayCheck[]
