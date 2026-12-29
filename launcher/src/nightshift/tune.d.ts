export const BASED_ON: string
export const LABELS: Record<string, string>

export interface TuneHardware {
  gpu: string | null
  vramBytes: number | null
  ramBytes: number | null
  logicalCores: number
  cpu: { name: string | null; hybrid: boolean | null; x3d: boolean; logicalCores: number }
}
export interface MainDisplay { width: number; height: number; refreshHz: number }
export type TuneValue = string | number | boolean | null
export type Tuning =
  | { matched: false; why: string }
  | { matched: true; launch: Record<string, TuneValue>; settings: Record<string, string>; reasons: Record<string, string>; accept: Record<string, string[]> }
export interface TuneChange { store: 'launch' | 'settings'; key: string; from: TuneValue; to: TuneValue; reason: string }
export interface TuneUndo { launch: Record<string, TuneValue>; settings: Record<string, TuneValue> }

export function tuneFor(hardware: TuneHardware | null, mainDisplay: MainDisplay | null): Tuning
export function changesFor(
  target: Extract<Tuning, { matched: true }>,
  currentLaunch: object | null,
  currentSettings: Record<string, string> | null,
): TuneChange[]
export function undoFrom(changes: TuneChange[]): TuneUndo
export function describeHardware(
  hardware: Partial<TuneHardware> | null | undefined,
  displays: Array<{ name: string; width: number; height: number; refreshHz: number; maxRefreshHz: number; primary: boolean }> | null | undefined,
): Array<{ label: string; value: string }>
export function showValue(key: string, value: TuneValue | undefined): string
export function needsAttention<T extends { id: string; status: string }>(checks: T[] | null | undefined, acknowledged?: string[]): T[]
export function tuneButton(state: { changes: number; busy: boolean; canSave: boolean }): { label: string; disabled: boolean; note: string }
