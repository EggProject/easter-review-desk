import { EventEmitter } from "node:events"
import { expect, it } from "@effect/vitest"
import { vi } from "vitest"
import { spawn } from "node:child_process"
import { rm } from "node:fs/promises"
import { installation } from "../../src/browser/extension-install/settings.ts"
import { launchChrome } from "../../src/browser/extension-install/chrome/chrome-process.ts"
import { removeProfile } from "../../src/browser/extension-install/chrome/profile.ts"

vi.mock("node:child_process", () => ({ spawn: vi.fn() }))
vi.mock("node:fs/promises", async (original) => ({
  ...await original<typeof import("node:fs/promises")>(),
  rm: vi.fn(),
}))

it("keeps the profile until Chrome exits after SIGTERM", async () => {
  const child = Object.assign(new EventEmitter(), {
    pid: 73, exitCode: null, signalCode: null, kill: vi.fn(() => true),
  })
  vi.mocked(spawn).mockReturnValue(child as unknown as ReturnType<typeof spawn>)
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
