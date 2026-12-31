import { toastTitle } from "@easter-review-desk/review-state/lib/feedback"
import { ThemeProvider as PreferenceProvider } from "@easter-review-desk/theme-preferences/components/theme-provider"
import { createWebPreferences } from "@easter-review-desk/theme-preferences/lib/preferences/handlers"
import type { ReactNode } from "react"
import { toast } from "@/components/ui/toast"
import { config } from "@/config"

export { useTheme } from "@easter-review-desk/theme-preferences/components/theme-provider"

const preferences = createWebPreferences(config.theme)
export const { webPreferences } = preferences

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <PreferenceProvider preferences={preferences} onFailure={message => toast.add({ type: "error", title: toastTitle(message) })}>
      {children}
    </PreferenceProvider>
  )
}
