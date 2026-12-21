import { expect, test, type Locator } from "@playwright/test"
import { join } from "node:path"
import { createReader, signIn } from "../../../src/browser/login.ts"
import { extension } from "../../live-page-marks/config.ts"
import { launchDockedWindow } from "../../live-page-submit/docked-window.ts"
import { configureDesk } from "../../live-page-submit/harness.ts"
import { startProductionDesk } from "../../live-page-submit/service.ts"
import { differences, pixels } from "../shared/compare.ts"
import { evidenceRoot, parity, scale, viewport } from "../config.ts"

const prototype = new URL("../../../../../docs/artifact/site/proto/index.html", import.meta.url)
const evidence = join(evidenceRoot, "../issue-468")

async function compare(name: string, reference: Locator, product: Locator) {
  async function render(region: Locator, variant: string) {
    await region.waitFor()
    await region.page().evaluate(async () => { await document.fonts.ready })
    return pixels(await region.screenshot({ ...parity.screenshot,
      // The portal overlays different review queues behind its rounded corners.
      ...(name === "keys" && { style: "#root { visibility: hidden }" }),
      path: join(evidence, name + "-" + variant + ".png") }))
  }
  const expected = await render(reference, "reference")
  const actual = await render(product, "product")
  expect(differences(expected, actual, [])).toBe(0)
}

test("authentication matches the prototype and the extension keeps the key across Chrome restarts", async ({ page, context }, info) => {
  const desk = await startProductionDesk()
  try {
    const user = createReader(desk.store, desk.url)
    const reference = await context.newPage()
    await reference.goto(prototype.href + "?screen=signin")
    await page.goto(desk.url)
    await compare("signin", reference.locator("form"), page.locator("form"))
    await page.getByLabel("E-mail-cím").fill(user.email)
    await page.getByLabel("Jelszó").fill(crypto.randomUUID())
    await page.getByRole("button", { name: "Belépés" }).click()
    await expect(page.getByRole("alert")).toHaveText("Hibás e-mail-cím vagy jelszó.")
    await signIn(page, user)
    await reference.goto(prototype.href)
    for (const screen of [page, reference]) await screen.getByRole("button", { name: "Fiók" }).click()
    await expect(page.getByRole("button", { name: "Kulcs létrehozása" })).toBeEnabled()
    await compare("keys", reference.getByRole("dialog"), page.getByRole("dialog"))
    await page.getByLabel("Kulcs neve").fill("Chrome")
    await page.getByRole("button", { name: "Kulcs létrehozása" }).click()
    const key = await page.getByLabel("Új API-kulcs").inputValue()
    expect(key.length).toBeGreaterThan(0)
    const launch = () => launchDockedWindow(info.outputPath("."), extension, viewport.width, viewport.height, scale)
    const first = await launch()
    try {
      const settings = await first.context.newPage()
      await settings.goto(prototype.href + "?screen=extension")
      const options = await first.context.newPage()
      await options.goto(`chrome-extension://${first.extensionId}/options.html`)
      await compare("extension", settings.locator("form"), options.locator("form"))
      await configureDesk(first.context, first.extensionId, desk.url, key)
    } finally {
      await first.close()
    }
    const second = await launch()
    try {
      const options = await second.context.newPage()
      await options.goto(`chrome-extension://${second.extensionId}/options.html`)
      await expect(options.getByLabel("API-kulcs")).toHaveValue(key)
    } finally {
      await second.close()
    }
    await page.getByRole("button", { name: "Visszavonás" }).click()
    await expect(page.getByText("Chrome", { exact: true })).toHaveCount(0)
    await page.getByRole("button", { name: "Kijelentkezés" }).click()
    await expect(page.getByLabel("Jelszó")).toBeVisible()
  } finally {
    await desk.stop()
  }
})
