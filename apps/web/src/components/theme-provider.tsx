import { createContext, use, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react"
import { toast } from "@/components/ui/toast"
import { toastTitle } from "@easter-review-desk/review-state/lib/feedback"
import { savePreferenceChange, themePreference, type PreferenceChange } from "@/lib/preferences/handlers"

const ThemeContext = createContext<{
  theme: string
  mode: ReturnType<typeof themePreference.getSnapshot>["mode"]
  saving: boolean
  save: (patch: PreferenceChange) => void
} | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { getSnapshot, subscribe } = themePreference
  const selection = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)

  useEffect(() => {
    window.addEventListener("storage", themePreference.followStorage)
    return () => { window.removeEventListener("storage", themePreference.followStorage) }
  }, [])

  function save(patch: PreferenceChange) {
    if (pending.current) return
    pending.current = true
    setSaving(true)
    void savePreferenceChange(patch).then(saved => {
      if (!saved) {
        const title = toastTitle("language" in patch ? "languageSaveError" : "themeSaveError")
        toast.add({ type: "error", title })
      }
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
