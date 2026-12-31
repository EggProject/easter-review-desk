import { EventEmitter } from "node:events"
import { vi } from "vitest"
import { mkdir, rename, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { createProfile, removeProfile, waitForProfile } from "@easter-review-desk/browser-harness/browser/extension-install/chrome/profile"
import { installation } from "@easter-review-desk/browser-harness/browser/extension-install/settings"

const subscribed = Promise.withResolvers<string>()
const changes = Object.assign(new EventEmitter(), { close: vi.fn() })
vi.mock("node:fs", async original => ({
  ...await original<typeof import("node:fs")>(),
  watch(directory: string, listener: (event: string, name: string) => void) {
    changes.on("change", listener)
    subscribed.resolve(directory)
    return changes
  },
}))

it("reads developer mode and the unpacked extension across atomic preference replacements", async () => {
  const folder = await createProfile()
  try {
    const { directory, preferences, securePreferences, unpackedLocation } = installation.profile
    const location = join(folder, directory)
    await mkdir(location)
    const update = join(location, "pending")
    const installed = waitForProfile(folder, "local")
    expect(await subscribed.promise).toBe(location)
    await writeFile(update, JSON.stringify({ extensions: { ui: { developer_mode: true } } }))
    await rename(update, join(location, preferences))
    changes.emit("change", "rename", preferences)
    await writeFile(update, JSON.stringify({ extensions: { settings: { local: { location: unpackedLocation } } } }))
    await rename(update, join(location, securePreferences))
    changes.emit("change", "rename", securePreferences)
    await expect(installed).resolves.toEqual({ developerMode: true, extensions: ["local"] })
    expect(changes.close).toHaveBeenCalledOnce()
  } finally {
    await removeProfile(folder)
  }
})
