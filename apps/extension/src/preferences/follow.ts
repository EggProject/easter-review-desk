import type { Preferences } from "@easter-review-desk/contract/http/preferences/preferences"
import { createThemePreference } from "@easter-review-desk/theme/runtime/theme-preference"
import { readPreferences } from "../config/preferences.ts"
import type { ServerAddressStorage } from "../config/server-address.ts"

interface PreferenceHandler {
  apply(preferences: Preferences | undefined): void
  clear(): void
  dispose(): void
}

export function followPreferences(
  storage: Pick<ServerAddressStorage, "get">,
  handlers: readonly PreferenceHandler[] = [createThemePreference("dark", "extension")],
  fetchImpl: typeof fetch = fetch,
) {
  let generation = 0
  for (const handler of handlers) handler.apply(undefined)

  async function refresh() {
    const current = ++generation
    const preferences = await readPreferences(storage, fetchImpl)
    if (generation !== current || !preferences) return
    for (const handler of handlers) handler.apply(preferences)
  }

  return {
    refresh,
    reset() {
      for (const handler of handlers) handler.clear()
      return refresh()
    },
    dispose() {
      generation++
      for (const handler of handlers) handler.dispose()
    },
  }
}
