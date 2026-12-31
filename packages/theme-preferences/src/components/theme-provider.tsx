import { createContext, use, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react"
import type { createWebPreferences, PreferenceChange } from "../lib/preferences/handlers.ts"

type WebPreferences = ReturnType<typeof createWebPreferences>

const ThemeContext = createContext<{
  theme: string
  mode: ReturnType<WebPreferences["themePreference"]["getSnapshot"]>["mode"]
  saving: boolean
  save: (patch: PreferenceChange) => void
} | null>(null)

interface ProviderProps {
  readonly children: ReactNode
  readonly preferences: WebPreferences
  readonly onFailure: (message: "languageSaveError" | "themeSaveError") => void
}

export function ThemeProvider({ children, preferences, onFailure }: ProviderProps) {
  const { themePreference, savePreferenceChange } = preferences
  const { getSnapshot, subscribe } = themePreference
  const selection = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)

  useEffect(() => {
    window.addEventListener("storage", themePreference.followStorage)
    return () => { window.removeEventListener("storage", themePreference.followStorage) }
  }, [themePreference])

  function save(patch: PreferenceChange) {
    if (pending.current) return
    pending.current = true
    setSaving(true)
    void savePreferenceChange(patch).then(saved => {
      if (!saved) onFailure("language" in patch ? "languageSaveError" : "themeSaveError")
    }).finally(() => {
      pending.current = false
      setSaving(false)
    })
  }

  return <ThemeContext value={{ ...selection, saving, save }}>{children}</ThemeContext>
}

export function useTheme() {
  const context = use(ThemeContext)
  if (!context) throw new Error("useTheme must be used within ThemeProvider")
  return context
}
