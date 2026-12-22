import { createContext, use, useState, type ReactNode } from "react"
import { Moon, Sun } from "lucide-react"
import type { Mode } from "@easter-review-desk/theme/config"
import { config } from "@/config"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

const HtmlScheme = createContext<{
  mode: Mode
  setMode: (mode: Mode) => void
} | null>(null)

// Boot and ThemeProvider resolve the system preference on the root before a review opens.
function openingMode(): Mode {
  if (typeof document === "undefined") return config.theme === "dark" ? "dark" : "light"
  const mode = document.documentElement.dataset.mode
  if (mode !== "light" && mode !== "dark") throw new Error("Missing resolved Desk mode")
  return mode
}

export function HtmlSchemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>(openingMode)
  return <HtmlScheme value={{ mode, setMode }}>{children}</HtmlScheme>
}

export function useHtmlScheme() {
  const scheme = use(HtmlScheme)
  if (!scheme) throw new Error("Missing HTML review scheme")
  return scheme
}

export function HtmlSchemeToggle() {
  const { mode, setMode } = useHtmlScheme()
  return (
    <ToggleGroup
      aria-label="HTML-oldal színsémája"
      variant="outline"
      spacing={0}
      value={[mode]}
      onValueChange={([next]) => {
        if (next === "light" || next === "dark") setMode(next)
      }}
    >
      <ToggleGroupItem value="light" aria-label="Világos HTML-oldal">
        <Sun data-icon="inline-start" /> Világos
      </ToggleGroupItem>
      <ToggleGroupItem value="dark" aria-label="Sötét HTML-oldal">
        <Moon data-icon="inline-start" /> Sötét
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
