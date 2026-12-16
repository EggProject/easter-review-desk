import { execFileSync } from "node:child_process"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const zipEntry = new URL("../../../../apps/server/test/app-routes/zip.ts", import.meta.url)

export async function zipBytes(
  members: readonly { readonly name: string; readonly bytes: Uint8Array }[]
): Promise<Uint8Array> {
  const folder = await mkdtemp(join(tmpdir(), "app-routes-zip-"))
  try {
    const files = await Promise.all(members.map(async (member, index) => {
      const file = `member-${String(index)}`
      await writeFile(join(folder, file), member.bytes)
      return { name: member.name, file }
    }))
    await writeFile(join(folder, "spec.json"), JSON.stringify({ members: files }))
    execFileSync("bun", [fileURLToPath(zipEntry), folder], {
      stdio: ["ignore", "ignore", "inherit"],
    })
    return new Uint8Array(await readFile(join(folder, "archive.zip")))
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}
