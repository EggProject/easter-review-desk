import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

export function archiveChecksum() {
  const source = new URL("./archive.ts", import.meta.url)
  return createHash("sha256").update(readFileSync(source)).digest("hex")
}
