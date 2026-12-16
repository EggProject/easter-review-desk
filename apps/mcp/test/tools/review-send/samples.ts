import { execFileSync } from "node:child_process"
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { ReviewSendInput } from "@easter-review-desk-mcp/contract/mcp/review-send"
import { Schema } from "effect"
import { png } from "../../../../../packages/test-kit/browser/app-routes/fixtures.ts"
import { zipBytes } from "../../../../../packages/test-kit/browser/app-routes/zip.ts"

const Samples = Schema.Struct({ cases: Schema.Struct({
  review_send: Schema.Array(Schema.Struct({ name: Schema.String, request: ReviewSendInput })),
}) })
const decodeSamples = Schema.decodeUnknownSync(Samples)
const { cases } = decodeSamples(JSON.parse(await readFile(
  new URL("../../../../../packages/contract/test/mcp/tools.json", import.meta.url), "utf8",
)))

export function sample(name: string) {
  const found = cases.review_send.find((entry) => entry.name === name)
  if (found === undefined) throw new Error(`Missing golden request: ${name}`)
  return found.request
}

export const text = sample("text without a file")
export const question = "Az ár lent van, a kép korábbi commitból készült. Elfogadod?"
export const widthWarning = "320-nak jelölve, 400 képpontnak mérve"

export async function archive(path: string, files: readonly { readonly name: string; readonly bytes: Uint8Array }[]) {
  await writeFile(path, await zipBytes(files))
}

export async function pair(folder: string, mismatch = false) {
  const golden = sample(mismatch ? "nonfatal width mismatch" : "ZIP with multi-file media only")
  if (golden.kind !== "before-after" && golden.kind !== "spec-vs-result") throw new Error("Expected the pair golden")
  const upload = join(folder, mismatch ? "warning.zip" : "card.zip")
  const widths = mismatch ? [320, 390] : [390, 480, 640, 960, 1280]
  const sides = await Promise.all(golden.sides.map(async ({ id, label }) => {
    const files = await Promise.all(widths.map(async (width, index) => {
      const name = `${id === "a" ? "regi" : "uj"}/${String(width)}.png`
      const mismatched = mismatch && id === "a" && width === 320
      const measured = mismatched ? 400 : width
      const base = await png(measured, (id === "a" ? 65 : 165) + index)
      const bytes = mismatched ? execFileSync("bun", ["-e", `
        const source = await Bun.stdin.bytes()
        await Bun.write(Bun.stdout, await new Bun.Image(source).resize(400, 300).png().bytes())
      `], { input: base }) : base
      return { name, bytes, shot: { src: name, width, commit: `commit-${id}-${String(width)}` } }
    }))
    return { id, label, files, shots: files.map(({ shot }) => shot) }
  }))
  const files = sides.flatMap(({ files }) => files)
  await archive(upload, files)
  const input = {
    ...golden, upload, question,
    sides: sides.map(({ id, label, shots }) => ({ id, label, shots })),
  }
  return { input, files }
}
