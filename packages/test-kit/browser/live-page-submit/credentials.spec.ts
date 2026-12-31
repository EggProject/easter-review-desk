import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { expect } from "@playwright/test"
import { test, pinChrome } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { fileURLToPath } from "node:url"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { authenticate } from "@easter-review-desk/browser-harness/browser/login"
import { contains, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { extension } from "../live-page-marks/config.ts"
import { suite } from "./config.ts"
import { startCountedServer } from "./counted-server.ts"
import { readGolden } from "./golden.ts"
import { configureDesk, markElement, prepareMarkingWindow, readMarks, startFixturePage, typeNote } from "./harness.ts"
import { openPanel } from "./panel.ts"
import { joinDeskAndChrome, startProductionDesk } from "./service.ts"

for (const mode of ["missing", "revoked"]) {
  test(`the real extension shows stream and submission errors with a ${mode} key`, async ({ page: desk }) => {
    const { viewport, panel: labels } = await readGolden()
    const fixture = await startCountedServer(fileURLToPath(new URL("../live-page-marks/", import.meta.url)))
    try {
      const { loaded, service } = await joinDeskAndChrome(startProductionDesk(), launchChromeWithExtension(extension, viewport.deviceScaleFactor))
      try {
        await pinChrome(loaded)
        let key = ""
        if (mode === "revoked") {
          await authenticate(desk.context(), service.url)
          await desk.goto(service.url)
          await desk.getByRole("button", { name: "Fiók" }).click()
          await desk.getByLabel("Kulcs neve").fill("Chrome")
          await desk.getByRole("button", { name: "Kulcs létrehozása" }).click()
          key = await desk.getByLabel("Új API-kulcs").inputValue()
          expect(key.length).toBeGreaterThan(0)
          await desk.getByRole("button", { name: "Visszavonás" }).click()
          await expect(desk.getByText("Chrome", { exact: true })).toHaveCount(0)
        }
        await configureDesk(loaded.context, loaded.extensionId, service.url, key)
        const { page, tabId } = await startFixturePage(loaded, fixture)
        const opened = await openPanel(loaded.context, loaded.extensionId, tabId)
        try {
          const { panel } = opened
          await page.bringToFront()
          expect(await rendered(panel, () => panel.evaluate("document.body.innerText"), contains("API-kulcs (HTTP 401)"))).toContain("API-kulcs (HTTP 401)")
          await prepareMarkingWindow(page, panel, suite.refusalWidth, suite.refusalHeight, viewport.deviceScaleFactor)
          await panel.clickText("Jelölés rajzolása")
          await markElement(page, panel, "#cart-count", 1)
          await typeNote(panel, 0, labels.note)
          await panel.enableNetwork()
          const pending = panel.waitForResponse(`${submissionsRoutes.submit}/`)
          await panel.clickText(labels.submitLabel)
          expect((await pending).status).toBe(401)
          const alert = () => panel.evaluate('document.querySelector(\'[data-submit-status="error"]\')?.innerText ?? ""')
          expect(await rendered(panel, alert, contains("HTTP 401"))).toContain("HTTP 401")
          expect(await readMarks(panel)).toHaveLength(1)
        } finally {
          await opened.close()
        }
      } finally {
        await Promise.all([loaded.close(), service.stop()])
      }
    } finally {
      await fixture.close()
    }
  })
}
