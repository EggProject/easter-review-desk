import { parity } from "../../../browser/prototype-parity/config.ts"
import { crc32, deflateSync } from "node:zlib"
import type { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { sha256, type UploadFile } from "../../../browser/app-routes/api.ts"

const chunk = (type: string, data: Uint8Array) => {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}

/** A solid RGB PNG, built locally so the history scene needs no image library and no shared item builders. */
function solidPng(width: number, height: number, [r, g, b]: readonly [number, number, number]) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [r, g, b]).flat())])
  return new Uint8Array(Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    chunk("IEND", new Uint8Array()),
  ]))
}

const accept = { id: "ok", label: "Rendben van", description: "Elfogadjuk ebben a formában.", recommended: true } as const

export const history = {
  sessionId: "s-w27",
  title: "Archivált képpár",
  issueKey: "ARCHIVE-1",
  note: "Az első kör képpárja rendben.",
  option: "Rendben van",
  button: "Elfogadom",
  decidedAt: "2026-12-11T20:31:00.000Z",
  uploadedAt: ["2026-12-11T19:00:00.000Z", "2026-12-11T20:40:00.000Z"],
  viewport: parity.stacked,
  picture: { width: 390, height: 900 },
  rounds: [
    { question: "Elfogadod az első kör képpárját?", colors: [[200, 90, 140], [210, 90, 140]] },
    { question: "Az új képpár megfelelő?", colors: [[220, 90, 140], [230, 90, 140]] },
  ],
} as const

/** One round of the same saved image pair: its own question and two sources of their own. */
export function round(n: 0 | 1, reviewId?: string): { meta: UploadMeta; files: UploadFile[]; hashes: string[] } {
  const { question, colors } = history.rounds[n]
  const [before, after] = colors.map((color) => solidPng(history.picture.width, history.picture.height, color))
  if (!before || !after) throw new Error("Missing round picture")
  return {
    meta: {
      sessionId: history.sessionId, title: history.title, question, kind: "before-after", issueKey: history.issueKey,
      page: "Terméklap", tags: ["keppar"], options: [accept],
      sides: [
        { id: "a", label: "Előtte", images: [{ path: "elotte.png", width: history.picture.width, commit: `old-${String(n)}` }] },
        { id: "b", label: "Utána", images: [{ path: "utana.png", width: history.picture.width, commit: `new-${String(n)}` }] },
      ],
      ...(reviewId === undefined ? {} : { reviewId }),
    },
    files: [{ name: "elotte.png", bytes: before, type: "image/png" }, { name: "utana.png", bytes: after, type: "image/png" }],
    hashes: [sha256(before), sha256(after)],
  }
}
