import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { receivePage } from "../../../../scripts/browser/receive-page.mts"

export async function buildAppBundle(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "app-routes-bundle-"))
  try {
    await receivePage("web", folder, folder)
    return folder
  } catch (error) {
    await rm(folder, { recursive: true, force: true })
    throw error
  }
}
