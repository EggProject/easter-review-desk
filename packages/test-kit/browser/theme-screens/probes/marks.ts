import { MarkColor } from "@easter-review-desk/domain-schemas/mark"
import { expect, type Page } from "@playwright/test"
import marks from "@easter-review-desk/mark-drawing/config.json" with { type: "json" }

export type Tone = typeof marks.palette.blue

const labels = {
  red: "Piros", blue: "Kék", green: "Zöld", yellow: "Sárga", purple: "Lila",
} satisfies Record<MarkColor, string>

// Resolve the source palette in the same Chrome that renders the web app, frame and live page.
export function markPalette(page: Page) {
  return page.evaluate(input => {
    const sample = document.createElement("span")
    return input.map(({ name, value, foreground }) => {
      sample.style.backgroundColor = value
      sample.style.color = foreground
      return { name, value: sample.style.backgroundColor, foreground: sample.style.color }
    })
  }, MarkColor.literals.map(name => ({ name, ...marks.palette[name] })))
}

export async function checkMarkScreen(page: Page, name: string) {
  if (!["jeloles-szin", "jeloles-html", "jeloles-html-kep"].includes(name)) return
  const palette = await markPalette(page)
  const selected = palette.find(tone => tone.name === (name === "jeloles-szin" ? "green" : "blue"))
  if (!selected) throw new Error("Missing selected mark colour")
  if (name !== "jeloles-html-kep") {
    const picker = page.getByRole("group", { name: "A jelölés színe" })
    for (const tone of palette) {
      const button = picker.getByRole("button", { name: labels[tone.name], exact: true })
      await expect(button).toHaveAttribute("aria-pressed", String(tone === selected))
      await expect(button.locator("span")).toHaveCSS("background-color", tone.value)
    }
  }
  if (name === "jeloles-szin") {
    await expect(page.locator("[data-mark-draft]")).toHaveCSS("outline-color", selected.value)
    return
  }
  const container = name === "jeloles-html-kep" ? page.getByRole("dialog") : page.locator("form")
  const frame = container.locator('img[alt="A megjelölt HTML-oldal"] + div')
  for (const side of ["top", "right", "bottom", "left"]) {
    await expect(frame).toHaveCSS(`border-${side}-color`, selected.value)
  }
}
