import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { execFileSync } from "node:child_process"
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { ReviewSendInput } from "@easter-review-desk-mcp/contract/mcp/review-send"
import { Schema } from "effect"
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

const serverFolder = fileURLToPath(new URL("../../../../server/", import.meta.url))
const decodePictures = Schema.decodeUnknownSync(Schema.Array(Schema.String))
const renderPictures = (pictures: readonly { width: number; color: number; mismatched: boolean }[]) => `
import sharp from "sharp"
const specs = ${JSON.stringify(pictures)}
const output = []
for (const { width, color, mismatched } of specs) {
  const measured = mismatched ? 400 : width
  const height = Math.max(24, Math.round(measured * 0.6))
  const base = await sharp({
    create: { width: measured, height, channels: 3, background: { r: color, g: 90, b: 140 } },
  }).png().toBuffer()
  const bytes = mismatched ? await new Bun.Image(base).resize(400, 300).png().bytes() : base
  output.push(Buffer.from(bytes).toString("base64"))
}
console.log(JSON.stringify(output))
`

export function pairSample(folder: string, mismatch = false) {
  const golden = sample(mismatch ? "nonfatal width mismatch" : "ZIP with multi-file media only")
  if (golden.kind !== "before-after" && golden.kind !== "spec-vs-result") throw new Error("Expected the pair golden")
  const upload = join(folder, mismatch ? "warning.zip" : "card.zip")
  const widths = mismatch ? [320, 390] : [390, 480, 640, 960, 1280]
  const sides = golden.sides.map(({ id, label }) => ({
    id, label, shots: widths.map((width) => ({
      src: `${id === "a" ? "regi" : "uj"}/${String(width)}.png`, width, commit: `commit-${id}-${String(width)}`,
    })),
  }))
  const pictures = sides.flatMap(({ id, shots }) => shots.map(({ src, width }, index) => ({
    src, width, color: (id === "a" ? 65 : 165) + index, mismatched: mismatch && id === "a" && width === 320,
  })))
  const encoded = decodePictures(JSON.parse(execFileSync(kit.stdio.runner, ["-e", renderPictures(pictures)], {
    cwd: serverFolder, encoding: "utf8",
  })))
  const files = pictures.map(({ src }, index) => {
    const bytes = encoded[index]
    if (bytes === undefined) throw new Error(`Missing PNG bytes for ${src}`)
    return { name: src, bytes: Buffer.from(bytes, "base64") }
  })
  return { input: { ...golden, upload, question, sides }, files }
}

export async function pair(folder: string, mismatch = false) {
  const fixture = pairSample(folder, mismatch)
  await archive(fixture.input.upload, fixture.files)
  return fixture
}
