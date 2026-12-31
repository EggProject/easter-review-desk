import { access, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { beforeEach, expect, it } from "@effect/vitest"
import { vi } from "vitest"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"

const chrome = vi.hoisted(() => ({
  send: vi.fn(),
  close: vi.fn(),
  probeOwner: vi.fn(),
}))

vi.mock("node:child_process", () => ({
  execFile: (_command: string, _args: string[], done: (error: null, result: { stdout: string }) => void) => {
    chrome.probeOwner()
    done(null, { stdout: "free\n" })
  },
}))

vi.mock("node:fs/promises", () => ({
  access: vi.fn(),
  mkdtemp: (prefix: string) => Promise.resolve(`${prefix}profile`),
  readFile: vi.fn(),
  rm: vi.fn(),
  writeFile: vi.fn(),
}))

vi.mock("@playwright/test", () => {
  const browser = {
    close: chrome.close,
    isConnected: () => true,
    newBrowserCDPSession: () => Promise.resolve({ send: chrome.send }),
  }
  return {
    chromium: {
      connectOverCDP: () => Promise.resolve(browser),
      launchPersistentContext: () => Promise.resolve({ browser: () => browser, close: chrome.close }),
    },
    expect: { poll: (probe: () => Promise<unknown>) => ({ toBe: async (value: unknown) => { expect(await probe()).toBe(value) } }) },
  }
})

const busy = Object.assign(new Error("Profile is still in use"), { code: "ENOTEMPTY" })
const options = { recursive: true, force: true, maxRetries: 3 }
const removeProfile = vi.mocked(rm)

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(access).mockResolvedValue(undefined)
  vi.mocked(readFile).mockResolvedValue("9222\n")
  chrome.close.mockResolvedValue(undefined)
  chrome.send.mockResolvedValue({ id: "extension" })
})

it("propagates a lasting profile removal failure", async () => {
  removeProfile.mockRejectedValue(busy)
  const loaded = await launchChromeWithExtension("/extension")

  await expect(loaded.close()).rejects.toBe(busy)
  expect(chrome.close).toHaveBeenCalledBefore(removeProfile)
  expect(removeProfile).toHaveBeenCalledExactlyOnceWith(join(tmpdir(), "review-desk-chrome-profile"), options)
})

it("keeps the extension load failure when removing its profile also fails", async () => {
  const earlier = new Error("Extension did not load")
  chrome.send.mockRejectedValue(earlier)
  removeProfile.mockRejectedValue(busy)

  await expect(launchChromeWithExtension("/extension")).rejects.toMatchObject({
    cause: earlier,
    errors: [earlier, busy],
  })
  expect(chrome.close).toHaveBeenCalledBefore(removeProfile)
  expect(removeProfile).toHaveBeenCalledExactlyOnceWith(join(tmpdir(), "review-desk-chrome-profile"), options)
})
