import { join } from "node:path"
import { unlinkSync, writeFileSync } from "node:fs"

// Register before acquisition. Vitest can exit without invoking its test hooks.
export function recordResource(kind: "builder" | "image" | "stack" | "tailscale", name: string) {
  const records = process.env.REVIEW_DESK_DOCKER_RECORDS
  if (!records || process.env.REVIEW_DESK_DOCKER_TESTS !== "1") return () => undefined
  if (!/^rd-[a-f0-9-]{36}$/u.test(name)) throw new Error(`Invalid test owner: ${name}`)
  const path = join(records, `${kind}.${name}`)
  writeFileSync(path, "", { flag: "wx" })
  return () => { unlinkSync(path) }
}
