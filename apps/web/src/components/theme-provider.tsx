import type { ThemeChange } from "@easter-review-desk/theme/runtime/theme-preference"
import { createContext, use, useEffect, useState, useSyncExternalStore, type ReactNode } from "react"
import { toast } from "@/components/ui/toast"
import { saveThemeChange, themePreference } from "@/lib/preferences/handlers"

const ThemeContext = createContext<{
  theme: string
  mode: ReturnType<typeof themePreference.getSnapshot>["mode"]
  saving: boolean
  save: (patch: ThemeChange) => void
} | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { getSnapshot, subscribe } = themePreference
  const selection = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    window.addEventListener("storage", themePreference.followStorage)
    return () => { window.removeEventListener("storage", themePreference.followStorage) }
  }, [])

  function save(patch: ThemeChange) {
    if (saving) return
    setSaving(true)
    void saveThemeChange(patch).then(saved => {
      if (!saved) {
        toast.add({ type: "error", title: "A téma mentése nem sikerült." })
      }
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
