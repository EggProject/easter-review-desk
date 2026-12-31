import { expect, type Page, type Worker } from "@playwright/test"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"

declare const chrome: {
  tabs: { captureVisibleTab(windowId: number, options: { format: "png" }): Promise<string> }
}

// Three quick marks can exceed Chrome's native capture quota. Replay the tab's
// own pixels for this gesture sequence and restore native capture even on failure.
export async function withRecordedTab(page: Page, worker: Worker, run: () => Promise<void>): Promise<void> {
  const recording = await page.screenshot()
  const restore = await worker.evaluateHandle((image) => {
    const original = chrome.tabs.captureVisibleTab.bind(chrome.tabs)
    let calls = 0
    chrome.tabs.captureVisibleTab = () => {
      calls++
      return Promise.resolve(image)
    }
    return () => {
      chrome.tabs.captureVisibleTab = original
      return calls
    }
  }, `data:image/png;base64,${recording.toString("base64")}`)
  let calls = 0
  await withRelease(run, async () => {
    calls = await withRelease(() => restore.evaluate(release => release()), () => restore.dispose())
  })
  expect(calls).toBe(3)
}
