import input from "../config.json" with { type: "json" }
import { decodeConfig } from "./config.ts"

export { modes, type Mode } from "./config.ts"

export const themeConfig = decodeConfig(input)

export function registeredTheme(value: unknown): boolean {
  return themeConfig.themes.some(({ id }) => id === value)
}
