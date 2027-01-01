import { rm } from "node:fs/promises"
import { test as base } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { buildAppBundle } from "./bundle.ts"
import { startDeskServer } from "./server.ts"

export function deskTest() {
  let bundle = ""
  const test = base.extend<{ deskUrl: string; deskBundle: string }>({
    deskBundle: async ({}, use) => {
      if (bundle === "") throw new Error("Missing built application bundle")
      await use(bundle)
    },
    deskUrl: async ({}, use) => {
      const server = await startDeskServer(bundle)
      try {
        await use(server.url)
      } finally {
        await server.stop()
      }
    },
  })
  test.beforeAll(async () => {
    bundle = await buildAppBundle()
  })
  test.afterAll(async () => {
    if (bundle !== "") await rm(bundle, { recursive: true, force: true })
  })
  return test
}
