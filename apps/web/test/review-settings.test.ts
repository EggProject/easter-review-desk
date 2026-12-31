import { expect, it, vi } from "vitest"

vi.mock("@easter-review-desk/review-state/config.json", async (original) => {
  const { default: settings } = await original<{ default: typeof import("@easter-review-desk/review-state/config.json") }>()
  return { default: { ...settings, keys: { ...settings.keys, edit: settings.keys.accept } } }
})

it("rejects conflicting review shortcuts when loading the web build", async () => {
  await expect(import("../build-options.ts")).rejects.toThrow("Shortcut keys must be distinct")
})
