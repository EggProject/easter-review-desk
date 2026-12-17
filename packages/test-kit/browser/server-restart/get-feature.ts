import { createHash } from "node:crypto"
import { SnapshotResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Schema } from "effect"
import type { FeatureRegistration } from "../../../../apps/mcp/src/stdio/entry.ts"
import type { ServerRequest } from "../../../../apps/mcp/src/config/server.ts"
import { register as registerGet } from "../../../../apps/mcp/test/tools/review-get/feature.ts"

const decodeExpected = Schema.decodeUnknownSync(Schema.Struct({
  id: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  hashes: Schema.NonEmptyArray(Schema.NonEmptyString),
}))
const decodeSnapshot = Schema.decodeUnknownSync(SnapshotResponse)

async function read(request: ServerRequest, path: string): Promise<Response> {
  const response = await request({ cache: "no-store" }, path)
  if (!(response instanceof Response)) throw new Error(JSON.stringify(response))
  if (!response.ok) throw new Error(`GET ${path} returned ${String(response.status)}`)
  return response
}

export const register: FeatureRegistration = async (server, request) => {
  const expected = decodeExpected(JSON.parse(process.env.RESTART_EXPECTED ?? "null"))
  const response = await read(request, `/api/reviews/${encodeURIComponent(expected.id)}`)
  const review = decodeSnapshot(await response.json())
  if (review.id !== expected.id || review.title !== expected.title || review.kind !== "before-after") {
    throw new Error("The restarted server returned a different review")
  }
  const hashes = await Promise.all(review.sides.flatMap(({ shots }) => [...shots]
    .sort((a, b) => b.width - a.width).slice(0, 1)
    .map(async ({ src }) => createHash("sha256").update(new Uint8Array(await (await read(request, src)).arrayBuffer())).digest("hex"))))
  if (hashes.length !== expected.hashes.length || hashes.some((hash, index) => hash !== expected.hashes[index])) {
    throw new Error(`Persisted media differs from the original upload: ${hashes.join(", ")}`)
  }
  await registerGet(server, request)
}
