import { execFileSync } from "node:child_process"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const webFolder = fileURLToPath(new URL("../../../../apps/web/", import.meta.url))

export async function buildAppBundle(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "app-routes-bundle-"))
  try {
    execFileSync(
      "bun",
      ["run", "build", "--configLoader", "native", "--outDir", folder, "--emptyOutDir"],
      { cwd: webFolder, stdio: ["ignore", "ignore", "inherit"] }
    )
    return folder
  } catch (error) {
    await rm(folder, { recursive: true, force: true })
    throw error
  }
}
