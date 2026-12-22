import { config } from "@/config"
import { followSystemMode } from "@easter-review-desk/theme/mode"
import { createContext, use, useLayoutEffect, useState, type ReactNode } from "react"

type Theme = typeof config.theme

const ThemeContext = createContext<{
  theme: Theme
  setTheme: (theme: Theme) => void
} | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState(config.theme)

  useLayoutEffect(() => {
    const root = document.documentElement
    if (theme === "system") {
      root.dataset.systemMode = ""
      return followSystemMode()
    }
    root.removeAttribute("data-system-mode")
    root.dataset.mode = theme
  }, [theme])

  return <ThemeContext value={{ theme, setTheme }}>{children}</ThemeContext>
}

export function useTheme() {
  const context = use(ThemeContext)
  if (!context) throw new Error("useTheme must be used within ThemeProvider")
  return context
}
