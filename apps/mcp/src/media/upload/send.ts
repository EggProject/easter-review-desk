import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { UploadRefused, UploadResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Schema } from "effect"
import type { ReadServer } from "../../tools/review-get/server.ts"

const endpoint = ReviewsGroup.endpoints.upload
const encode = Schema.encodeSync(Schema.fromJsonString(UploadMeta))
const decode = Schema.decodeUnknownSync(UploadResponse)
const decodeRefusal = Schema.decodeUnknownSync(UploadRefused)

export async function sendUpload(read: ReadServer, meta: UploadMeta, file?: File) {
  const body = new FormData()
  body.set("meta", encode(meta))
  if (file !== undefined) body.set("file", file)
  const response = await read(endpoint.path, { method: endpoint.method, headers: { "x-review-desk": "1" }, body })
  if (response.status === 422) throw new Error(decodeRefusal(await response.json()).message)
  if (response.status === 404 && meta.reviewId !== undefined) throw new Error(`${meta.reviewId}: ismeretlen tétel.`)
  if (!response.ok) throw new Error(`${endpoint.path}: HTTP ${String(response.status)}.`)
  return decode(await response.json())
}
