import { tmpdir } from "node:os"
import { join } from "node:path"
import { cp, mkdtemp, rm } from "node:fs/promises"
import { buildAppBundle } from "../../app-routes/bundle.ts"
import { test as base } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { setClock } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { startDeskServer } from "../../app-routes/server.ts"

export function deskTest(browser = base) {
  return browser.extend<{ deskUrl: string }, { bundle: string }>({
    bundle: [async ({}, use) => {
      const folder = await buildAppBundle()
      try {
        await use(folder)
      } finally {
        await rm(folder, { recursive: true, force: true })
      }
    }, { scope: "worker" }],
    deskUrl: async ({ bundle }, use) => {
      const server = await startDeskServer(bundle)
      try {
        await use(server.url)
      } finally {
        await server.stop()
      }
    },
  })
}

export async function useDeskCopy(bundle: string, template: string, clock: string, use: (url: string) => Promise<void>) {
  const folder = await mkdtemp(join(tmpdir(), "desk-copy-"))
  try {
    await cp(template, folder, { recursive: true })
    const server = await startDeskServer(bundle, folder)
    try {
      await setClock(server.url, clock)
      await use(server.url)
    } finally {
      await server.stop()
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

// Replay the sample through the real API once per worker. Only copy a
// closed store, including media and the PostgreSQL archive, into a private desk.
export function seededTest<A>(populate: (url: string) => Promise<A>, clock: string, browser = base) {
  return deskTest(browser).extend<{ seed: A }, { template: { folder: string; data: A } }>({
    template: [async ({ bundle }, use) => {
      const folder = await mkdtemp(join(tmpdir(), "desk-template-"))
      try {
        const server = await startDeskServer(bundle, folder)
        const data = await populate(server.url).finally(server.stop)
        await use({ folder, data })
      } finally {
        await rm(folder, { recursive: true, force: true })
      }
    }, { scope: "worker" }],
    seed: async ({ template }, use) => { await use(template.data) },
    deskUrl: async ({ bundle, template }, use) => { await useDeskCopy(bundle, template.folder, clock, use) },
  })
}
