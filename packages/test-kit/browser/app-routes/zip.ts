import { execFileSync } from "node:child_process"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const serverFolder = fileURLToPath(new URL("../../../../apps/server", import.meta.url))

const script = `
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect } from "effect"
import { member } from "./test/reviews/intake/assets.ts"
import { writeZip } from "./test/uploads/archive/zip-writer.ts"
const dir = process.env.ZIP_DIR
const spec = JSON.parse(await readFile(join(dir, "spec.json"), "utf8"))
const members = await Promise.all(spec.members.map(async (entry) => {
  const bytes = await readFile(join(dir, entry.file))
  return member(entry.name, new Uint8Array(bytes))
}))
await Effect.runPromise(writeZip(join(dir, "archive.zip"), members).pipe(
  Effect.provide(BunFileSystem.layer)
))
`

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
    execFileSync("bun", ["-e", script], {
      cwd: serverFolder,
      env: { ...process.env, ZIP_DIR: folder },
      stdio: ["ignore", "ignore", "inherit"],
    })
    return new Uint8Array(await readFile(join(folder, "archive.zip")))
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}
