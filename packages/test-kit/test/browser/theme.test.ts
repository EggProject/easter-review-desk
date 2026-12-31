import { afterEach, beforeEach, expect, it } from "@effect/vitest"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { vi } from "vitest"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { emulateMode, selectTheme, writeExtensionTheme } from "@easter-review-desk/browser-harness/browser/theme"

const chrome = vi.hoisted(() => ({ launch: vi.fn(), send: vi.fn(), close: vi.fn() }))

vi.mock("node:fs/promises", () => ({
  mkdtemp: (prefix: string) => Promise.resolve(`${prefix}profile`),
  rm: () => Promise.resolve(),
}))

vi.mock("@playwright/test", () => ({
  chromium: { launchPersistentContext: chrome.launch },
}))

interface Entry { readonly key: string, readonly id: string }

const storage = { setItem: vi.fn<(key: string, value: string) => void>() }
const [theme] = themeConfig.themes
if (theme === undefined) throw new Error("The theme registry is empty")

beforeEach(() => {
  vi.stubGlobal("localStorage", storage)
  vi.stubGlobal("origin", "http://desk.test")
  const browser = { newBrowserCDPSession: () => Promise.resolve({ send: chrome.send }) }
  chrome.launch.mockResolvedValue({ browser: () => browser, close: chrome.close })
  chrome.send.mockResolvedValue({ id: "extension" })
  chrome.close.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it("writes the registered theme under the configured key before any page script", async () => {
  const addInitScript = vi.fn((script: (entry: Entry) => void, entry: Entry) => { script(entry); return Promise.resolve() })
  await selectTheme({ addInitScript }, theme.id)
  expect(addInitScript).toHaveBeenCalledOnce()
  expect(addInitScript.mock.calls[0]?.[1]).toEqual({ key: themeConfig.storageKey, id: theme.id })
  expect(storage.setItem).toHaveBeenCalledExactlyOnceWith(themeConfig.storageKey, theme.id)
})

it("leaves the storage of an opaque origin untouched", async () => {
  vi.stubGlobal("origin", "null")
  vi.stubGlobal("localStorage", undefined)
  const addInitScript = vi.fn((script: (entry: Entry) => void, entry: Entry) => { script(entry); return Promise.resolve() })
  await selectTheme({ addInitScript }, theme.id)
  expect(addInitScript).toHaveBeenCalledOnce()
  expect(storage.setItem).not.toHaveBeenCalled()
})

it.each(["", "missing", theme.id.toUpperCase(), ` ${theme.id}`])("refuses the unregistered theme %j", async (id) => {
  const addInitScript = vi.fn((script: (entry: Entry) => void, entry: Entry) => { script(entry); return Promise.resolve() })
  const newPage = vi.fn()
  await expect(selectTheme({ addInitScript }, id)).rejects.toThrow(`Unregistered theme: ${id}`)
  await expect(writeExtensionTheme({ newPage }, "extension", id)).rejects.toThrow(`Unregistered theme: ${id}`)
  expect(addInitScript).not.toHaveBeenCalled()
  expect(newPage).not.toHaveBeenCalled()
})

function optionsPage(goto: () => Promise<null>) {
  return {
    goto: vi.fn(goto),
    evaluate: vi.fn((script: (entry: Entry) => void, entry: Entry) => { script(entry); return Promise.resolve() }),
    close: vi.fn(() => Promise.resolve()),
  }
}

it("writes the extension theme from the options page and closes it", async () => {
  const page = optionsPage(() => Promise.resolve(null))
  await writeExtensionTheme({ newPage: () => Promise.resolve(page) }, "abc", theme.id)
  expect(page.goto).toHaveBeenCalledExactlyOnceWith("chrome-extension://abc/options.html")
  expect(page.evaluate).toHaveBeenCalledAfter(page.goto)
  expect(storage.setItem).toHaveBeenCalledExactlyOnceWith(themeConfig.storageKey, theme.id)
  expect(page.close).toHaveBeenCalledAfter(page.evaluate)
})

it("closes the options page when it cannot be opened", async () => {
  const failure = new Error("net::ERR_BLOCKED_BY_CLIENT")
  const page = optionsPage(() => Promise.reject(failure))
  await expect(writeExtensionTheme({ newPage: () => Promise.resolve(page) }, "abc", theme.id)).rejects.toBe(failure)
  expect(page.evaluate).not.toHaveBeenCalled()
  expect(storage.setItem).not.toHaveBeenCalled()
  expect(page.close).toHaveBeenCalledOnce()
})

it.each(["light", "dark"] as const)("emulates the %s mode on a page and on a CDP target", async (mode) => {
  const emulateMedia = vi.fn(() => Promise.resolve())
  await emulateMode({ emulateMedia }, mode)
  expect(emulateMedia).toHaveBeenCalledExactlyOnceWith({ colorScheme: mode })
  const send = vi.fn(() => Promise.resolve({}))
  await emulateMode({ send }, mode)
  expect(send).toHaveBeenCalledExactlyOnceWith("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value: mode }],
  })
})

it("launches the extension Chrome in the requested colour scheme only when one is given", async () => {
  for (const colorScheme of ["light", "dark"] as const) {
    await (await launchChromeWithExtension("/extension", 1, [], colorScheme)).close()
    expect(chrome.launch).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ colorScheme }))
  }
  await (await launchChromeWithExtension("/extension")).close()
  expect(chrome.launch.mock.lastCall?.[1]).not.toHaveProperty("colorScheme")
  expect(chrome.send).toHaveBeenLastCalledWith("Extensions.loadUnpacked", { path: "/extension" })
})
