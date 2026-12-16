import type { Page } from "@playwright/test"

declare const chrome: {
  storage: { local: { set(values: Record<string, string>): Promise<void> } }
  tabs: {
    get(id: number): Promise<{ id?: number; active: boolean; windowId: number }>
    query(query: { url: string }): Promise<Array<{ id?: number }>>
    update(id: number, change: { active: boolean }): Promise<unknown>
    captureVisibleTab(windowId: number, options: { format: "png" }): Promise<string>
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
