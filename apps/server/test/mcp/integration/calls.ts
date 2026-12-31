import { serverMeta } from "../tools/follow/wire.ts"
import { expect } from "@effect/vitest"
import { Predicate } from "effect"
import tasks from "../../../../../packages/contract/test/mcp/tasks.json" with { type: "json" }
import { arrivalDeadlineMs } from "@easter-review-desk/event-delivery/arrival"
import { instant, option } from "../tools/follow/stimuli.ts"
import { text } from "@easter-review-desk/test-fixtures/server/mcp/tools/review-send/samples"
import { body, type Frame, type Rpc } from "@easter-review-desk/test-fixtures/server/mcp/integration/wire"

export const call = (rpc: Rpc, name: string, args: object, capable = true) =>
  rpc("tools/call", { name, arguments: args }, capable)

export function check({ raw, id }: Frame, result: object) {
  expect(raw).toStrictEqual({ jsonrpc: "2.0", id, result: { ...tasks.cancelAck.result, ...result, _meta: serverMeta } })
}

export const message = (text: string) => ({ content: [{ type: "text", text }] })

export type Settle = <A>(call: Promise<A>) => Promise<A>

export async function send(rpc: Rpc, settle: Settle, extra: object = {}, round = 1, input: object = text) {
  expect(body(await rpc("server/discover"))).toHaveProperty("capabilities.tools")
  const frame = await settle(call(rpc, "review_send", { ...input, options: [option], ...extra }))
  const result = body(frame)
  if (!Predicate.hasProperty(result, "structuredContent") || !Predicate.hasProperty(result.structuredContent, "id") ||
    typeof result.structuredContent.id !== "string") throw new Error(JSON.stringify(result))
  const { id } = result.structuredContent
  const url: unknown = expect.stringMatching(/^http:\/\/[^/]+\/\?review=.+$/)
  check(frame, { content: [], structuredContent: {
    id, url, round, delivery: "neither",
    warnings: ["No browser reported the notification outcome."], previousDecisions: [],
  } })
  return id
}

// The server clock after a send at this minute: review_send waited until the arrival deadline.
export const afterSend = (minute: number) => new Date(Date.parse(instant(minute)) + arrivalDeadlineMs).toISOString()

export async function follow(rpc: Rpc, review_id: string, at: string, title = tasks.cancelledWorking.statusMessage) {
  const frame = await call(rpc, "review_follow", { review_id })
  const result = body(frame)
  if (!Predicate.hasProperty(result, "taskId") || typeof result.taskId !== "string" || !result.taskId) throw new Error(JSON.stringify(result))
  const task = { ...tasks.cancelledWorking, statusMessage: title, taskId: result.taskId, createdAt: at, lastUpdatedAt: at }
  check(frame, task)
  return { ...task, resultType: "complete" }
}

export async function cancel(rpc: Rpc, taskId: string) {
  const { raw, id } = await rpc("tasks/cancel", { taskId })
  expect(raw).toStrictEqual({ ...tasks.cancelAck, id, result: { ...tasks.cancelAck.result, _meta: serverMeta } })
}

export async function poll(rpc: Rpc, expected: Awaited<ReturnType<typeof follow>> & { result?: object }) {
  const { raw, id } = await rpc("tasks/get", { taskId: expected.taskId })
  const golden = expected.status === "cancelled" ? tasks.cancelled : expected.status === "working" ? tasks.working : tasks.roundFirst
  expect(raw).toStrictEqual({ ...golden, id, result: { ...expected, _meta: serverMeta } })
}
