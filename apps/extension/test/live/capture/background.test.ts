import { restrictedPage } from "@easter-review-desk/chrome-integration/page-access"
import { config } from "@/config/settings.ts"
import { expect, it, vi } from "@effect/vitest"
import { createLiveCaptureHandler } from "@easter-review-desk/page-capture/live-background"

const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2sAAAAASUVORK5CYII="
const panel = { id: "extension-id", url: "chrome-extension://extension-id/sidepanel.html" }

type Tab = { active: boolean; windowId: number; url?: string }
const page: Tab = { active: true, windowId: 4, url: `${config.protocols[0]}//zoldsegbolt.example/kosar` }

function setup(tab: Tab = page) {
  const get = vi.fn<(tabId: number) => Promise<Tab>>().mockResolvedValue(tab)
  const captureVisibleTab = vi.fn<(windowId: number, options: { format: "png" }) => Promise<string>>()
    .mockResolvedValue(png)
  const browser = {
    restrictedPage: (url: string | undefined) => restrictedPage(config, url),
    runtime: { id: "extension-id", getURL: (path: string) => `chrome-extension://extension-id/${path}` },
    tabs: { get, captureVisibleTab },
  }
  return { handle: createLiveCaptureHandler(browser), get, captureVisibleTab }
}

it("captures the visible picture of the requested tab for the panel", async () => {
  const { handle, captureVisibleTab, get } = setup()
  const reply = await handle({ live: "capture", id: "c1", tabId: 12 }, panel)
  expect(reply).toEqual({ live: "captured", id: "c1", dataUrl: png })
  expect(get.mock.calls).toEqual([[12], [12]])
  expect(captureVisibleTab).toHaveBeenCalledExactlyOnceWith(4, { format: "png" })
})

it("refuses a capture request that comes from a content script instead of the panel", async () => {
  const { handle, captureVisibleTab } = setup()
  const reply = await handle({ live: "capture", id: "c1", tabId: 12 }, { ...panel, tab: { id: 12 } })
  expect(reply).toEqual({ live: "refused", id: "c1", reason: "panel" })
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

it("refuses a capture request that comes from the extension's options page", async () => {
  const { handle, get, captureVisibleTab } = setup()
  const reply = await handle(
    { live: "capture", id: "c1", tabId: 12 },
    { id: "extension-id", url: "chrome-extension://extension-id/options.html" },
  )
  expect(reply).toEqual({ live: "refused", id: "c1", reason: "panel" })
  expect(get).not.toHaveBeenCalled()
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

it("ignores a message from another extension and a message that is not a capture request", () => {
  const { handle, captureVisibleTab } = setup()
  expect(handle({ live: "capture", id: "c1", tabId: 12 }, { ...panel, id: "other" })).toBeUndefined()
  expect(handle({ live: "mark", mark: {} }, panel)).toBeUndefined()
  expect(handle({ live: "capture", id: "c1" }, panel)).toBeUndefined()
  expect(captureVisibleTab).not.toHaveBeenCalled()
})

it.each([
  ["a Chrome page", { active: true, windowId: 4, url: undefined }],
  ["the Chrome Web Store", { active: true, windowId: 4, url: "https://chromewebstore.google.com/detail/abc" }],
  ["another extension's page", { active: true, windowId: 4, url: "chrome-extension://other/page.html" }],
])("refuses %s without a picture", async (_name, tab) => {
  const { handle, captureVisibleTab } = setup(tab)
  expect(await handle({ live: "capture", id: "c1", tabId: 12 }, panel)).toEqual({
    live: "refused",
    id: "c1",
    reason: "restricted",
  })
  expect(captureVisibleTab).not.toHaveBeenCalled()
})
it("refuses an inactive tab before and after the capture", async () => {
  const inactive = setup({ ...page, active: false })
  expect(await inactive.handle({ live: "capture", id: "c1", tabId: 12 }, panel)).toEqual({
    live: "refused",
    id: "c1",
    reason: "inactive",
  })
  expect(inactive.captureVisibleTab).not.toHaveBeenCalled()

  const moved = setup()
  moved.get.mockResolvedValueOnce(page).mockResolvedValueOnce({ ...page, active: false })
  expect(await moved.handle({ live: "capture", id: "c1", tabId: 12 }, panel)).toEqual({
    live: "refused",
    id: "c1",
    reason: "inactive",
  })
  expect(moved.captureVisibleTab).toHaveBeenCalledTimes(1)
})

it("reports a missing tab and a Chrome capture error as failures", async () => {
  const missing = setup()
  missing.get.mockRejectedValueOnce(new Error("No tab with id: 12"))
  expect(await missing.handle({ live: "capture", id: "c1", tabId: 12 }, panel)).toEqual({
    live: "failed",
    id: "c1",
    reason: "tab",
  })
  expect(missing.captureVisibleTab).not.toHaveBeenCalled()

  const refused = setup()
  refused.captureVisibleTab.mockRejectedValueOnce(new Error("This request exceeds the quota"))
  expect(await refused.handle({ live: "capture", id: "c1", tabId: 12 }, panel)).toEqual({
    live: "failed",
    id: "c1",
    reason: "capture",
  })
  expect(refused.get).toHaveBeenCalledTimes(1)
})

it("discards a picture taken during navigation in the same active tab", async () => {
  const { handle, get, captureVisibleTab } = setup()
  get.mockResolvedValueOnce(page).mockResolvedValueOnce({ ...page, url: "https://shop.example/other" })
  expect(await handle({ live: "capture", id: "c1", tabId: 12 }, panel)).toEqual({
    live: "refused",
    id: "c1",
    reason: "inactive",
  })
  expect(captureVisibleTab).toHaveBeenCalledTimes(1)
})
