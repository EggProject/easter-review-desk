import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

// Bun embeds the digest in a server bundle. The unbundled server reads the same sources.
export function migrationChecksum(...files: readonly string[]) {
  const sources = files.map(file => readFileSync(new URL(file, import.meta.url), "utf8"))
  return createHash("sha256").update(JSON.stringify(sources)).digest("hex")
}
