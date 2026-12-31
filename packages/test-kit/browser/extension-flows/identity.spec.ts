import { config } from "@easter-review-desk/browser-harness/config"
import { createProfile, removeProfile } from "@easter-review-desk/browser-harness/browser/extension-install/chrome/profile"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { expect, test } from "@playwright/test"
import { cp } from "node:fs/promises"
import { join, resolve } from "node:path"
import { inspectExtension } from "./chrome.ts"

test("measures both MV3 identities and retains the Desk when the installation reloads from the same directory", async () => {
  const root = await createProfile()
  await withRelease(async () => {
    const build = resolve("../../apps/extension", config.extensionBuild)
    const folder = join(root, "Review Desk")
    const profile = join(root, "installed-profile")
    // Each directory has its own path-derived ID. CDP removes its temporary install on exit.
    await cp(build, folder, { recursive: true })
    const unpacked = await inspectExtension(build, join(root, "unpacked-profile"))
    const installed = await inspectExtension(folder, profile)
    const reloaded = await inspectExtension(folder, profile, "https://desk.example")
    expect(installed.id).not.toBe(unpacked.id)
    expect(installed.manifest).toEqual(unpacked.manifest)
    expect(installed.granted).toEqual(unpacked.granted)
    expect(reloaded).toEqual(installed)
    console.log("Chrome extension identities", JSON.stringify({ unpacked, installed, reloaded }))
  }, () => removeProfile(root))
})
