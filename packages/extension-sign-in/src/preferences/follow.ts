import type { Preferences } from "@easter-review-desk/http-contract/preferences/preferences"
import { createThemePreference } from "@easter-review-desk/theme-preferences/theme-preferences"
import { readPreferences } from "../config/preferences.ts"
import type { PreferenceStorage } from "../address-storage.ts"
import type { DeskConnection } from "../extension-sign-in.ts"
import { createLanguagePreference, type ExtensionPage } from "./language.ts"

interface PreferenceHandler {
  apply(preferences: Preferences | undefined): void | Promise<void>
  clear(): void | Promise<void>
  dispose(): void
}

export async function followPagePreferences(page: ExtensionPage, connection: DeskConnection, storage: PreferenceStorage) {
  const language = await createLanguagePreference(page, storage)
  return followPreferences(connection, [createThemePreference("dark", "extension"), language])
}

export function followPreferences(
  connection: DeskConnection,
  handlers: readonly PreferenceHandler[],
  fetchImpl: typeof fetch = fetch,
) {
  let generation = 0
  let lifetime = new AbortController()
  let clearing: Promise<unknown> | undefined
  for (const handler of handlers) void handler.apply(undefined)

  async function refresh() {
    if (lifetime.signal.aborted) return
    const current = ++generation
    if (clearing) {
      await clearing
      if (current !== generation) return
      clearing = undefined
    }
    const preferences = await readPreferences(connection, fetchImpl, lifetime.signal)
    if (generation !== current || !preferences) return
    await Promise.all(handlers.map(handler => Promise.resolve(handler.apply(preferences))))
  }

  return {
    refresh,
    reset() {
      if (lifetime.signal.aborted) return Promise.resolve()
      lifetime.abort()
      lifetime = new AbortController()
      clearing = Promise.all(handlers.map(handler => Promise.resolve(handler.clear())))
      return refresh()
    },
    dispose() {
      if (lifetime.signal.aborted) return
      generation++
      lifetime.abort()
      for (const handler of handlers) handler.dispose()
    },
  }
}
