import { palette } from "@easter-review-desk/mark-drawing/palette"
import plugin from "tailwindcss/plugin"

export default plugin((api) => {
  const values: Record<string, string> = {}
  for (const [name, tone] of Object.entries(palette)) {
    values[`--mark-${name}`] = tone.value
    values[`--mark-${name}-foreground`] = tone.foreground
  }
  api.addBase({ ":root": values })
})
