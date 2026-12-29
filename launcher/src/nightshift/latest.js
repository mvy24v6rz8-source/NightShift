// NightShift (GPL-3.0-or-later). A value that is read again on every refresh. Callers that ask while a read runs
// share it, and each hears when it is done; a failed read leaves `fallback`.

export function latest(read, fallback) {
  let value
  let running
  return {
    value: () => value,
    busy: () => running !== undefined,
    refresh() {
      if (!running) {
        let reading
        try {
          reading = Promise.resolve(read())
        } catch (error) {
          reading = Promise.reject(error)
        }
        running = reading
          .then(next => { value = next }, () => { value = fallback })
          .finally(() => { running = undefined })
      }
      return running
    },
  }
}

/** Wraps a question so that it is never open twice: a call while one is open answers `busy` at once. */
export function exclusive(ask, busy) {
  let open = false
  return async (...args) => {
    if (open) return busy
    open = true
    try {
      return await ask(...args)
    } finally {
      open = false
    }
  }
}
