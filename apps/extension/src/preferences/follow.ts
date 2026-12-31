import type { Preferences } from "@easter-review-desk/http-contract/preferences/preferences"
import { createThemePreference } from "@easter-review-desk/theme-preferences/theme-preferences"
import { readPreferences } from "../config/preferences.ts"
import type { ServerAddressStorage } from "../config/server-address.ts"
import { config } from "../config/settings.ts"
import { createLanguagePreference, type ExtensionPage } from "./language.ts"

interface PreferenceHandler {
  apply(preferences: Preferences | undefined): void | Promise<void>
  clear(): void | Promise<void>
  dispose(): void
}

export async function followPagePreferences(page: ExtensionPage) {
  const language = await createLanguagePreference(page)
  return followPreferences(chrome.storage[config.storageArea], [createThemePreference("dark", "extension"), language])
}

export function followPreferences(
  storage: Pick<ServerAddressStorage, "get">,
  handlers: readonly PreferenceHandler[],
  fetchImpl: typeof fetch = fetch,
) {
  let generation = 0
  let clearing: Promise<unknown> | undefined
  for (const handler of handlers) void handler.apply(undefined)

  async function refresh() {
    const current = ++generation
    if (clearing) {
      await clearing
      if (current !== generation) return
      clearing = undefined
    }
    const preferences = await readPreferences(storage, fetchImpl)
    if (generation !== current || !preferences) return
    await Promise.all(handlers.map(handler => Promise.resolve(handler.apply(preferences))))
  }

  return {
    refresh,
    reset() {
      clearing = Promise.all(handlers.map(handler => Promise.resolve(handler.clear())))
      return refresh()
    },
    dispose() {
      generation++
      for (const handler of handlers) handler.dispose()
    },
  }
}
