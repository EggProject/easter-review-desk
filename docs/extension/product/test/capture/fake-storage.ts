import type { ServerAddressStorage } from "../../lib/config/server-address.ts"

export function fakeStorage(): ServerAddressStorage {
  const values = new Map<string, unknown>()
  return {
    get(key) {
      return Promise.resolve({ [key]: values.get(key) })
    },
    set(items) {
      for (const [key, value] of Object.entries(items)) {
        values.set(key, value)
      }
      return Promise.resolve()
    },
  }
}
