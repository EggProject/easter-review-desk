import { registerReviewFollow } from "@easter-review-desk/hyper-transport/mcp/tools/review-follow/register"
import { registerTasks } from "@easter-review-desk/hyper-transport/mcp/tasks/receiver"
import { mediaFixture, type Wire } from "../handler.ts"
import { registerReviewGet } from "@easter-review-desk/hyper-transport/mcp/tools/review-get/register"
import { config } from "../../../../src/settings.ts"
import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { expect } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, CLIENT_INFO_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Predicate } from "effect"
import tasks from "../../../../../../packages/contract/test/mcp/tasks.json" with { type: "json" }
import { projectAddress } from "../project.ts"

export const serverMeta = { "io.modelcontextprotocol/serverInfo": { name: "review-desk", version: contractConfig.taskVersion } }
export const extensions = { "io.modelcontextprotocol/tasks": {} }

type RequestWire = Wire
export type Response = Awaited<ReturnType<RequestWire>>
type Request = (method: string, params: { _meta: ReturnType<typeof meta>; [key: string]: unknown }) => Promise<Response>


export const wire = (address: string, _folder: string, session: string, use: (rpc: Request) => Promise<void>) =>
  mediaFixture(address, (server, request) => {
    registerReviewGet(server, request)
    registerReviewFollow(server, request)
    registerTasks(server, request)
  }, projectAddress, (request) => use(async (method, { _meta, ...params }) =>
    request(method, { ...params, _meta: { ..._meta, [CLIENT_INFO_META_KEY]: { name: session, version: "1.0.0" } } })))

export function meta(capable = true) {
  return { [PROTOCOL_VERSION_META_KEY]: config.mcp.protocolVersion, [CLIENT_CAPABILITIES_META_KEY]: capable ? { extensions } : {} }
}

export const call = (rpc: Request, name: string, reviewId: string, capable = true) =>
  rpc("tools/call", { name, arguments: { review_id: reviewId }, _meta: meta(capable) })

export const poll = (rpc: Request, taskId: string, capable = true) =>
  rpc("tasks/get", { taskId, _meta: meta(capable) })

export const cancel = (rpc: Request, taskId: string, capable = true) =>
  rpc("tasks/cancel", { taskId, _meta: meta(capable) })

export function result(response: Response) {
  if (!Predicate.hasProperty(response, "result")) throw new Error(JSON.stringify(response))
  return response.result
}

export function expectResult(response: Response, body: object) {
  expect(response).toStrictEqual({ jsonrpc: "2.0", id: response.id, result: { ...body, _meta: serverMeta } })
}

export function expectCancel(response: Response) {
  expect(response).toStrictEqual({ ...tasks.cancelAck, id: response.id, result: { ...tasks.cancelAck.result, _meta: serverMeta } })
}
