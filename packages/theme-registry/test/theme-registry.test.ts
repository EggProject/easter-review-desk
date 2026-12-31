import { registeredTheme, themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, it } from "vitest"

it("ships EggProject as the only registered theme in both modes", () => {
  expect(themeConfig.default).toBe("eggproject")
  expect(themeConfig.themes).toEqual([{
    id: "eggproject", label: "EggProject", modes: ["light", "dark"], file: "src/themes/eggproject/mapping.css",
  }])
  expect(registeredTheme("eggproject")).toBe(true)
  for (const value of ["klasszikus", "EggProject", "probe", "", null, undefined, {}, [], true, 0]) {
    expect(registeredTheme(value)).toBe(false)
  }
})
