import { decodeConfig } from "@easter-review-desk/hyper-transport/config"
import { serverData } from "../../../../scripts/browser/server-settings.mts"
import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { suite as scenario } from "./config.ts"
import { config } from "@easter-review-desk/browser-harness/config"
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import { ReviewSendResult } from "@easter-review-desk/mcp-contract/review-send"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/client"
import { Schema } from "effect"
import { randomUUID } from "node:crypto"
import { basename } from "node:path"
import { readFile } from "node:fs/promises"
import { handler } from "../../../../apps/server/test/mcp/tools/handler.ts"
import { transfers } from "@easter-review-desk/hyper-transport/mcp/media/transfers"
import { registerReviewSend } from "@easter-review-desk/hyper-transport/mcp/tools/review-send/register"

const serverSettings = decodeConfig(serverData)

export const sessionId = "worker-send"
const decodeSend = Schema.decodeUnknownSync(ReviewSendResult)
const _meta = { [PROTOCOL_VERSION_META_KEY]: "2026-07-28", [CLIENT_CAPABILITIES_META_KEY]: {} }
const evidence = new URL(`../../../../docs/evidence/${scenario.evidence}/`, import.meta.url)

export async function sendReview(
  address: string, input: Readonly<Record<string, unknown>>, fixtureAddress = address,
) {
  const files = transfers(serverSettings.mcp, fixtureAddress, randomUUID(), Date.now)
  const wire = handler(fixtureAddress, (server, request) => {
    registerReviewSend(server, address, request)
  }, address, files)
  async function send(args: object) {
    const frame = await wire("tools/call", { _meta, name: "review_send", arguments: { session_id: sessionId, ...args } })
    if (!("result" in frame) || frame.result.resultType !== "complete") throw new Error(JSON.stringify(frame))
    return frame.result
  }
  let review = input
  if (typeof input.upload === "string") {
    const bytes = await readFile(input.upload)
    const file = { name: basename(input.upload), type: "application/zip", size: bytes.length }
    const { url } = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))((await send({ file })).structuredContent)
    const response = await files.handle(new Request(url, {
      method: "PUT", headers: { "content-type": file.type, "content-length": String(bytes.length) }, body: bytes,
    }), fetch)
    const ref = Schema.decodeUnknownSync(Schema.Struct({ upload: Schema.NonEmptyString }))(await response.json())
    review = { ...input, ...ref }
  }
  const payload = await send({ review })
  const result = decodeSend(payload).structuredContent
  expect(result.url).toBe(address + "/?review=" + result.id)
  return result
}

export async function capture(page: Page, name: string) {
  const { viewport, deviceScaleFactor } = config.browser
  expect(await rendered(page, () => page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), matches([
    viewport.width, viewport.height, deviceScaleFactor,
  ]))).toEqual([
    viewport.width, viewport.height, deviceScaleFactor,
  ])
  expect(await rendered(page, () => page.getByTestId("image-shot").evaluateAll((images) =>
    images.length > 0 && images.every((image) => image instanceof HTMLImageElement && image.naturalWidth > 0)), matches(true))).toBe(true)
  await page.evaluate(async () => { await document.fonts.ready })
  await mkdir(fileURLToPath(evidence), { recursive: true })
  await page.screenshot({ path: fileURLToPath(new URL(name, evidence)), animations: config.rendering.animations, scale: config.rendering.scale })
}
