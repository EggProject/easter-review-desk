import type { Page } from "@playwright/test"

declare const chrome: {
  storage: { local: { set(values: Record<string, string>): Promise<void> } }
  tabs: {
    get(id: number): Promise<{ id?: number; active: boolean; windowId: number }>
    query(query: { url: string }): Promise<Array<{ id?: number }>>
    update(id: number, change: { active: boolean }): Promise<unknown>
    captureVisibleTab: (windowId: number, options: { format: "png" }) => Promise<string>
  }
}

async function worker(page: Page) {
  const context = page.context()
  return context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker")
}

export async function changeCaptureAddress(page: Page, address: string) {
  await (await worker(page)).evaluate((url) => chrome.storage.local.set({ deskServerUrl: url }), address)
}

export async function activateOtherTabDuringCapture(page: Page, url: string) {
  await (await worker(page)).evaluate(async (url) => {
    const [other] = await chrome.tabs.query({ url })
    const id = other?.id
    if (id === undefined) throw new Error("Missing other tab")
    const original = chrome.tabs.get.bind(chrome.tabs)
    chrome.tabs.get = async (idToCheck) => {
      chrome.tabs.get = original
      await chrome.tabs.update(id, { active: true })
      return original(idToCheck)
    }
  }, url)
}

export async function askChromeToCaptureMissingWindow(page: Page) {
  await (await worker(page)).evaluate(() => {
    const original = chrome.tabs.captureVisibleTab.bind(chrome.tabs)
    chrome.tabs.captureVisibleTab = (_windowId, options) => {
      chrome.tabs.captureVisibleTab = original
      return original(1_000_000_000, options)
    }
  })
}

export async function controlCaptureQuota(page: Page) {
  const recovery = await (await worker(page)).evaluateHandle(() => {
    const original = chrome.tabs.captureVisibleTab
    const requested = Promise.withResolvers<undefined>()
    const picture = Promise.withResolvers<string>()
    let calls = 0
    chrome.tabs.captureVisibleTab = async (windowId, options) => {
      calls += 1
      if (calls <= 2) return original.call(chrome.tabs, windowId, options)
      if (calls === 3) throw new Error("This request exceeds the MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND quota.")

      chrome.tabs.captureVisibleTab = original
      requested.resolve(undefined)
      return picture.promise
    }
    return { requested: requested.promise, respond: picture.resolve }
  })

  return async () => {
    await recovery.evaluate(({ requested }) => requested)
    // Capture the current tab while the request is pending without spending a third native quota slot.
    const png = await page.screenshot()
    await recovery.evaluate(({ respond }, dataUrl) => { respond(dataUrl) }, `data:image/png;base64,${png.toString("base64")}`)
    await recovery.dispose()
  }
}
