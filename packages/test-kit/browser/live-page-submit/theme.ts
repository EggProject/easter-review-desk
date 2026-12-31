import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { expect } from "@playwright/test"
import type { Panel } from "./panel.ts"

export async function expectTheme(
  panel: Panel, selector: string, colors: Readonly<Record<string, string>>,
): Promise<void> {
  expect(await rendered(panel, () => panel.evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)})
    if (!element) return { missing: ${JSON.stringify(selector)} }
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
      return { visibility: getComputedStyle(element).visibility, opacity: getComputedStyle(element).opacity,
        display: getComputedStyle(element).display, bounds: element.getBoundingClientRect().toJSON(),
        parent: element.parentElement?.outerHTML.split('>').at(0) }
    }
    const probe = document.createElement('span')
    document.body.append(probe)
    const computed = getComputedStyle(element)
    try {
      return Object.fromEntries(Object.entries(${JSON.stringify(colors)}).map(([property, token]) => {
        probe.style.setProperty(property, token)
        const expected = getComputedStyle(probe).getPropertyValue(property)
        return [property, expected !== '' && computed.getPropertyValue(property) === expected]
      }))
    } finally {
      probe.remove()
    }
  })()`), matches(Object.fromEntries(Object.keys(colors).map((property) => [property, true])))), `Rendered theme for ${selector}`)
    .toEqual(Object.fromEntries(Object.keys(colors).map((property) => [property, true])))
}
