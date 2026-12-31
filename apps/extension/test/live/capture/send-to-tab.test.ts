import { sendToTab } from "@easter-review-desk/chrome-integration/send-to-tab"
import { afterEach, expect, it, vi } from "vitest"

afterEach(() => { vi.unstubAllGlobals() })

const mode = { live: "mode", picking: true } as const

it("requires a true acknowledgement from the requested tab", async () => {
  const sendMessage = vi.fn<() => Promise<unknown>>()
  vi.stubGlobal("chrome", { tabs: { sendMessage } })
  for (const reply of [undefined, null, false, 1, "true", { value: true }]) {
    sendMessage.mockResolvedValueOnce(reply)
    expect(await sendToTab(7, mode)).toBe(false)
  }
  sendMessage.mockResolvedValueOnce(true)
  expect(await sendToTab(7, mode)).toBe(true)
  expect(sendMessage).toHaveBeenLastCalledWith(7, mode)
})

it("reports an unreachable tab without throwing", async () => {
  const sendMessage = vi.fn().mockRejectedValue(new Error("Receiving end does not exist."))
  vi.stubGlobal("chrome", { tabs: { sendMessage } })
  expect(await sendToTab(7, mode)).toBe(false)
})
