import { test } from "@playwright/test"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { fixtureAddress } from "@easter-review-desk/browser-harness/config"
import { extension } from "../live-page-marks/config.ts"
import { pairs, prepare, requirePlatform, screenLaunch } from "./config.ts"
import { proveFonts } from "./probes/fonts.ts"

const web = fileURLToPath(new URL("../../../../apps/web/dist/", import.meta.url))

test.describe.configure({ mode: "parallel" })
test.beforeAll(() => { requirePlatform() })

for (const pair of pairs) {
  test(pair.folder + " loads only the registered fonts on web, options and side panel", async () => {
    const chrome = await launchChromeWithExtension(extension, null, screenLaunch.args, pair.mode)
    await withRelease(async () => {
      const origin = "chrome-extension://" + chrome.extensionId
      for (const url of [fixtureAddress + "/login", origin + "/options.html", origin + "/sidepanel.html"]) {
        const page = await chrome.context.newPage()
        await prepare(page, pair)
        await page.route("**/*", route => {
          const request = route.request().url()
          const { pathname } = new URL(request)
          if (request.startsWith(origin + "/")) return route.continue()
          if (!request.startsWith(fixtureAddress + "/")) return route.abort()
          const file = pathname === "/login" ? "index.html" : pathname
          return route.fulfill({ path: join(web, file) })
        })
        await proveFonts(page, pair, url)
        await page.close()
      }
    }, () => chrome.close())
  })
}
