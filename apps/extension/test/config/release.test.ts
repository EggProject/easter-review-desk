import { afterEach, expect, it, vi } from "@effect/vitest"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it.each([
  { given: "0.63.0", version: "0.63.0" },
  { given: undefined, version: "0.1.0" },
])("builds version $version when a release passes $given", async ({ given, version }) => {
  vi.stubEnv("REVIEW_DESK_EXTENSION_VERSION", given)
  const { default: extension } = await import("../../wxt.config.ts")
  expect(extension.manifest).toMatchObject({ version })
})

// The release and the download link of the manual name this file.
it("packs the extension under one name in every version", async () => {
  const { default: extension } = await import("../../wxt.config.ts")
  expect(extension.zip).toEqual({ artifactTemplate: "review-desk-chrome-extension.zip" })
})
