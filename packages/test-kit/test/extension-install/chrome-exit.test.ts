import { EventEmitter } from "node:events"
import { expect, it } from "@effect/vitest"
import { vi } from "vitest"
import { rm } from "node:fs/promises"
import { installation } from "../../src/browser/extension-install/settings.ts"
import { launchChrome } from "../../src/browser/extension-install/chrome/chrome-process.ts"
import { removeProfile } from "../../src/browser/extension-install/chrome/profile.ts"

const spawn = vi.hoisted(() => vi.fn<() => EventEmitter>())
vi.mock("node:child_process", () => ({ spawn }))
vi.mock("node:fs/promises", async (original) => ({
  ...await original<typeof import("node:fs/promises")>(),
  rm: vi.fn(),
}))

it("keeps the profile until Chrome exits after SIGTERM", async () => {
  const child = Object.assign(new EventEmitter(), {
    pid: 73, exitCode: null, signalCode: null, kill: vi.fn(() => true),
  })
  spawn.mockReturnValue(child)
  const launching = launchChrome("chrome-stub", "/profile")
  child.emit("spawn")
  const chrome = await launching
  const cleanup = chrome.stop().then(() => removeProfile("/profile"))
  expect(child.kill).toHaveBeenCalledExactlyOnceWith("SIGTERM")
  await Promise.resolve()
  expect(rm).not.toHaveBeenCalled()
  child.emit("exit", 0, null)
  await cleanup
  expect(rm).toHaveBeenCalledExactlyOnceWith("/profile", {
    recursive: true, force: true, maxRetries: installation.profile.maxRetries, retryDelay: installation.profile.retryDelayMs,
  })
})
