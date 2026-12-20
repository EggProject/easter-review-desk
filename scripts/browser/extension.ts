import { readFileSync } from "node:fs"
import { resolve } from "node:path"

export function prebuiltExtension(product: string) {
  const status = readFileSync(resolve(product, "../../dist/browser/extension.status"), "utf8")
  if (status !== "0") throw new Error(`Unverified extension build status: ${JSON.stringify(status)}`)
  return { status: Number(status) }
}
