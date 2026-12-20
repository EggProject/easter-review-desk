import { seedDesk } from "../../../fixtures/prototype-parity/shell-navigation/decisions.ts"
import { rendered, matches as sameValue } from "../../../src/browser/rendered.ts"
import { expect, type Page } from "@playwright/test"
import { queue } from "../../../fixtures/prototype-parity/shell-navigation/queue.ts"
import { footerButton } from "../../../goldens/prototype-parity/shell-navigation/queue.ts"
import { rectangles, theme } from "../../../goldens/prototype-parity/shell-navigation/shell.ts"
import { compareScene, queueScene, ready, report, type Scene } from "./scene.ts"
import { seededTest } from "../shared/service.ts"

const test = seededTest(seedDesk, queue.clock)
test.use({ viewport: queue.viewport, colorScheme: queue.colorScheme })

const dark: Scene = {
  ...queueScene,
  filename: "varakozok-sotet.png",
  rectangles: rectangles["varakozok-sotet.png"],
  masks: [footerButton],
  drive: async (page) => {
    await ready(page)
    await page.reload()
    await ready(page)
    await page.getByRole("group", { name: "Téma" }).getByText("Sötét", { exact: true }).click()
    await expect(page.locator("html")).toHaveClass(/\bdark\b/)
    await page.mouse.move(0, 0)
    expect(await rendered(page, () => page.evaluate(async () => {
      await new Promise(requestAnimationFrame)
      return document.getAnimations().length
    }), sameValue(0))).toBe(0)
  },
}

async function colors(page: Page) {
  return page.evaluate((parts) => Object.fromEntries(Object.entries(parts).map(([part, selector]) => {
    const element = document.querySelector(selector)
    if (!element) throw new Error(`Missing ${part}`)
    const { backgroundColor, color, borderColor } = getComputedStyle(element)
    return [part, { backgroundColor, color, borderColor }]
  })), theme.parts)
}

test("the dark Várakozók matches the prototype and its theme colours", async ({ page, browser, deskUrl }) => {
  let reference: Awaited<ReturnType<typeof colors>> | undefined
  const images = await compareScene({ ...dark, drive: async (page) => {
    await dark.drive(page)
    reference ??= await colors(page)
  } }, page, browser, deskUrl)
  expect(reference).toEqual(theme.dark)
  expect(await colors(page)).toEqual(reference)
  await page.evaluate(() => { document.documentElement.classList.remove("dark") })
  expect(await colors(page)).not.toEqual(reference)
  await page.evaluate(() => { document.documentElement.classList.add("dark") })
  expect(report(dark, images).outside, "different pixels outside the footer button").toBe(0)
})
