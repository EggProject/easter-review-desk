import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test as base } from "@playwright/test"
import { sampleBundle } from "../../../../docs/prototype/src/lib/sample-html.ts"
import { startStaticServer } from "../../src/browser/static-server.ts"

export const test = base.extend<{ cartUrl: string }>({
  cartUrl: async ({}, use) => {
    const bundle = sampleBundle({ id: "chrome-driver", flavor: "prototype", layout: "summary-right" })
    const folder = await mkdtemp(join(tmpdir(), "browser-smoke-cart-"))
    try {
      for (const [name, content] of Object.entries(bundle.files)) {
        await writeFile(join(folder, name), content)
      }
      const server = await startStaticServer(folder)
      try {
        await use(`${server.url}/${bundle.entry}`)
      } finally {
        await server.close()
      }
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  },
})
