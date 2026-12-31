import { testTranslations } from "@easter-review-desk/i18n/testing"
import { config } from "@easter-review-desk/review-state/config"
import { expect, it } from "vitest"
import {
  defaultMarkColor,
  markColorClasses,
  markColors,
  markerColor,
} from "@easter-review-desk/review-state/lib/mark-colors"

it("lists the mark colours in order and follows the language", async () => {
  const translations = await testTranslations("hu")
  const t = translations.getFixedT(null, "web")
  expect(markColors(t)).toEqual([
    { color: "red", name: "Piros" },
    { color: "blue", name: "Kék" },
    { color: "green", name: "Zöld" },
    { color: "yellow", name: "Sárga" },
    { color: "purple", name: "Lila" },
  ])
  await translations.changeLanguage("en")
  expect(markColors(t)).toEqual([
    { color: "red", name: "Red" },
    { color: "blue", name: "Blue" },
    { color: "green", name: "Green" },
    { color: "yellow", name: "Yellow" },
    { color: "purple", name: "Purple" },
  ])
})

it("defaults a marker without a colour to the configured colour", () => {
  expect(defaultMarkColor).toBe(config.marks.color)
  expect(markerColor({})).toBe(config.marks.color)
  expect(markerColor({ color: "red" })).toBe("red")
})

it("maps every colour to its outline, badge and swatch classes", async () => {
  const translations = await testTranslations("hu")
  for (const { color } of markColors(translations.getFixedT(null, "web"))) {
    expect(markColorClasses[color]).toEqual({
      outline: `outline-mark-${color}`,
      border: `border-mark-${color}`,
      ring: `ring-mark-${color}`,
      badge: `bg-mark-${color} text-mark-${color}-foreground`,
      swatch: `bg-mark-${color}`,
    })
  }
})
