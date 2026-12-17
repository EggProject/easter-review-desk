import { execFileSync } from "node:child_process"
import { readFile, writeFile } from "node:fs/promises"
import { isAbsolute, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { Predicate } from "effect"
import golden from "../../goldens/assembled-mcp/decision.json" with { type: "json" }
import { zipBytes } from "../app-routes/zip.ts"

function png(spec: object, offset?: number) {
  return execFileSync("bun", ["-e", `
    import sharp from "sharp"
    const image = sharp({ create: ${JSON.stringify(spec)} })
    const left = ${JSON.stringify(offset)}
    if (left !== undefined) {
      image.composite([{ input: { create: { width: 640, height: 384, channels: 3, background: "#2365bc" } }, left, top: 192 }])
        .removeAlpha()
    }
    process.stdout.write(await image.png().toBuffer())
  `], { cwd: fileURLToPath(new URL("../../../../apps/server/", import.meta.url)), stdio: ["ignore", "pipe", "inherit"] })
}

const crop = png(golden.crop)
export async function pictures(folder: string) {
  const upload = join(folder, "pair.zip")
  await writeFile(upload, await zipBytes([80, 320].map((left, index) => ({
    name: index === 0 ? "a.png" : "b.png", bytes: png({ width: 1280, height: 768, channels: 3, background: "#f2f5fc" }, left),
  }))))
  return upload
}

export async function expected(folder: string, result: unknown, decision = golden.decision) {
  if (!Predicate.hasProperty(result, "structuredContent") || !Predicate.hasProperty(result.structuredContent, "markers") ||
    !Array.isArray(result.structuredContent.markers)) throw new Error(JSON.stringify(result))
  const first: unknown = result.structuredContent.markers[0]
  if (!Predicate.hasProperty(first, "cropPath") || typeof first.cropPath !== "string") throw new Error(JSON.stringify(first))
  const { cropPath } = first
  if (!isAbsolute(cropPath) || !/^review-crops-[^/]+\/[^/]+\.png$/.test(relative(folder, cropPath))) {
    throw new Error("Unexpected crop path " + cropPath)
  }
  if (!(await readFile(cropPath)).equals(crop)) throw new Error("Incorrect crop bytes at " + cropPath)
  return {
    content: [{ type: "image", data: crop.toString("base64"), mimeType: "image/png" }],
    structuredContent: { ...decision, markers: [{ ...golden.marker, cropPath }] },
  }
}
