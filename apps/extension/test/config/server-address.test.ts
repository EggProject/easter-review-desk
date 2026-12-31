import { expect, it, vi } from "@effect/vitest"
import { createBackgroundHandler } from "@easter-review-desk/page-capture/background"
import { allowedOrigin } from "@easter-review-desk/page-capture/origin"
import { readDeskSettings, saveDeskSettings } from "@/config/key.ts"
import { readServerAddress, saveServerAddress } from "@easter-review-desk/extension-sign-in/address-storage"
import { config } from "@/config/settings.ts"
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

it("stores the address and its origin-specific key together and reads them back", async () => {
  const storage = fakeStorage()
  const set = vi.fn(storage.set.bind(storage))
  const address = "https://desk.example:8443/path?view=review#mark"
  expect(await readDeskSettings(storage)).toEqual({ address: "", apiKey: "" })
  expect(await saveDeskSettings({ set }, ` ${address} `, " test-key ")).toEqual({ saved: true })
  expect(set).toHaveBeenCalledExactlyOnceWith({
    [config.addressKey]: address,
    [config.apiKeyPrefix + "https://desk.example:8443"]: "test-key",
  })
  expect(await readDeskSettings(storage)).toEqual({ address, apiKey: "test-key" })
  expect(await saveDeskSettings(storage, "http://localhost:4100", "")).toEqual({ saved: true })
  expect(await readDeskSettings(storage)).toEqual({ address: "http://localhost:4100", apiKey: "" })
})

it.each(["", "  ", "ftp://example.org", "abc", "https:", "http:abc", "http:///desk", "https://host:99999"])(
  "rejects %j without touching the stored address or key",
  async (address) => {
    const set = vi.fn()
    expect(await saveDeskSettings({ set }, address, "test-key")).toEqual({
      addressError: address.trim() ? "InvalidDeskAddress" : "AddressRequired",
    })
    expect(set).not.toHaveBeenCalled()
  },
)

it("reports storage failures without disclosing a browser error or credentials", async () => {
  const get = vi.fn().mockRejectedValue(new Error("storage failed"))
  const set = vi.fn().mockRejectedValue(new Error("storage failed"))
  const address = "https://desk.example"
  const failed = { address: "", apiKey: "", storageError: "UnreadableSettings" }
  expect(await readDeskSettings({ get })).toEqual(failed)
  get.mockResolvedValueOnce({ [config.addressKey]: address })
  expect(await readDeskSettings({ get })).toEqual(failed)
  expect(await saveDeskSettings({ set }, address, "test-key")).toEqual({
    storageError: "SaveFailed",
  })
})
