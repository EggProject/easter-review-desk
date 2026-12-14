import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "@playwright/test"
import { sampleBundle } from "../../../../docs/prototype/src/lib/sample-html.ts"
import { startStaticServer } from "../../src/browser/static-server.ts"
import { activateMugPlus, expectCartState, expectPinnedViewport, openCart } from "./cart.ts"

const suiteFolder = fileURLToPath(new URL(".", import.meta.url))

test("the prototype summary-right cart keeps focus and updates totals from the keyboard", async ({ page }) => {
  const bundle = sampleBundle({ id: "chrome-driver", flavor: "prototype", layout: "summary-right" })
  const folder = await mkdtemp(join(tmpdir(), "review-desk-cart-"))
  try {
    for (const [name, text] of Object.entries(bundle.files)) {
      await writeFile(join(folder, name), text)
    }
    const server = await startStaticServer(folder)
    try {
      await openCart(page, `${server.url}/index.html`)
      await expectPinnedViewport(page)
      await activateMugPlus(page)
      await expectCartState(page)
    } finally {
      await server.close()
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})

test("the saved cart sample keeps focus and updates totals from the keyboard", async ({ page }) => {
  const server = await startStaticServer(suiteFolder)
  try {
    await openCart(page, `${server.url}/index.html`)
    await expectPinnedViewport(page)
    await activateMugPlus(page)
    await expectCartState(page)
  } finally {
    await server.close()
  }
})
