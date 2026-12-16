import { readFile } from "node:fs/promises"
import { basename } from "node:path"

export async function readUpload(path: string) {
  try {
    const bytes = await readFile(path)
    return new File([bytes], basename(path), { type: Bun.file(path).type })
  } catch (cause) {
    throw new Error(`${path}: ${cause instanceof Error ? cause.message : String(cause)}`)
  }
}
