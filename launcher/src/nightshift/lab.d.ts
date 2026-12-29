export const presets: Record<string, [string, string, string]>
export type Machine = { gpu: string; output: string; frames: string; scaler: string }
export interface Card extends Machine {
  schema: string
  preset: string
  fps: number
  low: number
  rendered: number | null
  seconds: number
  stutters: number
}
export function hardware(gpu: unknown, resolution: unknown, settings: object): Machine
export function makeCard(machine: Machine, settings: object, capture: object): Card | null
export function validate(x: unknown): Card | null
export function matches(cards: Card[], machine: Machine): Card[]
export function ranking(
  cards: Card[],
): { id: string; name: string; n: number; low: number; fps: number; stalls: number }[]
export function suggest(vram: number, history: object[], local: Card[]): [string, string]
