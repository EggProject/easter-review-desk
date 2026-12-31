import { seedDesk } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/decisions"
import { rendered, matches as sameValue } from "@easter-review-desk/browser-harness/browser/rendered"
import { expect, type Page } from "@playwright/test"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { theme } from "../../../goldens/review-flows/shell-navigation/shell.ts"
import { driveScene, queueScene, ready, type Scene } from "./scene.ts"
import { seededTest } from "../shared/service.ts"

const test = seededTest(seedDesk, queue.clock)
test.use({ viewport: queue.viewport, colorScheme: queue.colorScheme })

const dark: Scene = {
  ...queueScene,
  drive: async (page) => {
    await ready(page)
    await page.reload()
    await ready(page)
    await page.getByRole("group", { name: "Mód" }).getByText("Sötét", { exact: true }).click()
    await expect(page.locator("html")).toHaveAttribute("data-mode", "dark")
    await page.mouse.move(0, 0)
    await settled(page)
  },
}

async function settled(page: Page) {
  expect(await rendered(page, () => page.evaluate(async () => {
    await new Promise(requestAnimationFrame)
    return document.getAnimations().length
  }), sameValue(0))).toBe(0)
}

async function setDeskMode(page: Page, mode: "light" | "dark") {
  await page.evaluate(mode => { document.documentElement.dataset.mode = mode }, mode)
  await settled(page)
}

async function colors(page: Page) {
  return page.evaluate((parts) => Object.fromEntries(Object.entries(parts).map(([part, selector]) => {
    const element = document.querySelector(selector)
    if (!element) throw new Error(`Missing ${part}`)
    const { backgroundColor, color, borderColor } = getComputedStyle(element)
    return [part, { backgroundColor, color, borderColor }]
  })), theme.parts)
}

test("the dark Várakozók shows its theme colours", async ({ page, deskUrl }) => {
  await driveScene(dark, page, deskUrl, "varakozok-sotet.png")
  expect(await colors(page)).toEqual(theme.dark)
  try {
    await setDeskMode(page, "light")
    expect(await colors(page)).not.toEqual(theme.dark)
  } finally {
    await setDeskMode(page, "dark")
  }
  expect(await colors(page)).toEqual(theme.dark)
})
