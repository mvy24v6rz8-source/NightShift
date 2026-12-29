export function latest<T>(read: () => T | Promise<T>, fallback?: T): {
  value(): T | undefined
  busy(): boolean
  refresh(): Promise<void>
}
