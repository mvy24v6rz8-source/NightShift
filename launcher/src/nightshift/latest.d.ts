export function latest<T>(read: () => T | Promise<T>, fallback?: T): {
  value(): T | undefined
  busy(): boolean
  refresh(): Promise<void>
}
export function exclusive<A extends unknown[], T>(ask: (...args: A) => Promise<T>, busy: T): (...args: A) => Promise<T>
