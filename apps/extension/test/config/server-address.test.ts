import { expect, it } from "@effect/vitest"
import { createBackgroundHandler } from "@/capture/background.ts"
import { allowedOrigin } from "@/capture/origin.ts"
import { readServerAddress, saveServerAddress } from "@/config/server-address.ts"
import { fakeStorage } from "../support/fake-storage.ts"

it("reads the identical address when the options storage is reopened and compares only its origin", async () => {
  const storage = fakeStorage()
  const address = "https://desk.example:8443/path?view=review#mark"
  expect(await readServerAddress(storage)).toBeUndefined()
  await saveServerAddress(storage, address)
  const reopened = { get: (key: string) => storage.get(key) }
  expect(await readServerAddress(reopened)).toBe(address)
  expect(await allowedOrigin(reopened, "https://desk.example:8443")).toBe(true)
  expect(await allowedOrigin(reopened, address)).toBe(false)
})

it.each(["", "/relative/path", "data:text/html,desk", "file:///desk"])(
  "refuses an address without a configured HTTP origin: %j",
  async (address) => {
    const storage = fakeStorage()
    await saveServerAddress(storage, address)
    expect(await allowedOrigin(storage, "http://127.0.0.1:3100")).toBe(false)
    expect(await allowedOrigin(storage, "null")).toBe(false)
  },
)

it("refuses hello and capture when the address is absent or unreadable", async () => {
  const unexpected = () => { throw new Error("Unexpected browser call") }
  const browser = { runtime: { getManifest: unexpected }, tabs: { get: unexpected, captureVisibleTab: unexpected } }
  const sender = { origin: "http://127.0.0.1:3100", frameId: 0, tab: { id: 7, windowId: 2, active: true } }

  for (const storage of [fakeStorage(), { get: () => Promise.reject(new Error("Cannot read setting")) }]) {
    const handle = createBackgroundHandler(browser, storage)
    expect(await handle({ reviewDesk: "hello", id: "hello" }, sender)).toEqual({
      reviewDesk: "refused", id: "hello",
    })
    expect(await handle({ reviewDesk: "capture", id: "mark" }, sender)).toEqual({
      reviewDesk: "refused", id: "mark",
    })
  }
})

it("uses the existing Chrome local address without resetting it", async () => {
  const storage = fakeStorage()
  await storage.set({ deskServerUrl: "https://existing.example" })
  expect(await readServerAddress(storage)).toBe("https://existing.example")
  await saveServerAddress(storage, "https://changed.example")
  expect(await storage.get("deskServerUrl")).toEqual({ deskServerUrl: "https://changed.example" })
})
