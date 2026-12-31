import { prebuiltExtension } from "../../../../scripts/browser/extension.ts"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"

const productUrl = new URL("../../../../apps/extension/", import.meta.url)
const product = fileURLToPath(productUrl)
const extensionUrl = new URL(shared.extensionBuild + "/", productUrl)
const extension = fileURLToPath(extensionUrl)

test.beforeAll(() => {
  const build = prebuiltExtension(product)
  expect(build.status, "extension build exit code").toBe(0)
})

test("loads the built MV3 extension and records the headed Chrome environment", async () => {
  const manifest: unknown = JSON.parse(await readFile(new URL("manifest.json", extensionUrl), "utf8"))
  expect(manifest).toMatchObject({ manifest_version: 3, host_permissions: expect.arrayContaining(["<all_urls>"]) })

  const display = process.env.DISPLAY
  const image = process.env.REVIEW_DESK_BROWSER_IMAGE
  if (!display || !image) throw new Error("the headed display and browser image must be recorded")
  const loaded = await launchChromeWithExtension(extension)
  try {
    const browser = loaded.context.browser()
    if (browser === null) throw new Error("the headed Chrome has no browser session")
    const expectedUrl = `chrome-extension://${loaded.extensionId}/background.js`
    if (!loaded.context.serviceWorkers().some((worker) => worker.url() === expectedUrl)) {
      await loaded.context.waitForEvent("serviceworker", { predicate: (worker) => worker.url() === expectedUrl })
    }
    expect(loaded.context.serviceWorkers().map((worker) => worker.url())).toContain(expectedUrl)
    const record = {
      chrome: browser.browserType().executablePath(),
      version: browser.version(),
      image,
      platform: `${process.platform}/${process.arch}`,
      display,
      environment: "headed Chrome on Xvfb",
    }
    console.log(`extension-capture headed environment ${JSON.stringify(record)}`)
  } finally {
    await loaded.close()
  }
})
