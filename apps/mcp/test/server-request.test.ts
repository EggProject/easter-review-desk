import { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"
import { expect, it, onTestFinished, vi } from "@effect/vitest"
import { ProtocolErrorCode } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import { configureServer, type ServerRequest } from "../src/config/server.ts"
import { announceSession } from "../src/session/client.ts"
import { taskJson, taskRequest } from "../src/tasks/http.ts"
import { queryDecisions } from "../src/tools/decisions-search/query.ts"
import { annotateReview } from "../src/tools/review-annotate/annotate.ts"
import { reviewChangeRequest } from "../src/tools/review-annotate/server.ts"
import { assignSubmission } from "../src/tools/submission-assign/register.ts"

const taskPath = "/api/tasks/task%2Fone?source=desk"
const annotation = { review_id: "review/one", comment: "Reply" }
const assignment = { submission_id: "sub/one?", session_id: "session-one", issue: "" }
const jsonHeaders = { "content-type": "application/json" }
const toolError = (text: string): ToolError => ({ isError: true, content: [{ type: "text", text }] })
const offline = "ServerUnreachable: A szerver nem érhető el. Ok: offline"
const unreachable = toolError(offline)

it("forwards the task route, defaults to GET and preserves explicitly supplied options and errors", async () => {
  const task = { status: "working" }
  const request = vi.fn<ServerRequest>().mockResolvedValueOnce(Response.json(task))
    .mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(unreachable)
  const init: RequestInit = { method: "POST", headers: jsonHeaders, body: "{}" }
  expect(await taskJson(await taskRequest(taskPath, undefined, request), "Unknown task")).toEqual(task)
  expect(await taskRequest("/api/tasks/task%2Fone/cancel", init, request)).toHaveProperty("status", 204)
  expect(request.mock.calls.slice(0, 2)).toEqual([
    [{ method: "GET" }, taskPath],
    [init, "/api/tasks/task%2Fone/cancel"],
  ])
  await expect(taskRequest(taskPath, undefined, request)).rejects.toMatchObject({
    code: ProtocolErrorCode.InternalError, message: offline,
  })
  await expect(taskJson(new Response(null, { status: 404 }), "Unknown task")).rejects.toMatchObject({
    code: ProtocolErrorCode.InvalidParams, message: "Unknown task",
  })
  await expect(taskJson(new Response("offline", { status: 503 }), "Unknown task")).rejects.toMatchObject({
    code: ProtocolErrorCode.InternalError, message: "HTTP 503: offline",
  })
})

it("announces only the session ID and preserves refusal and request errors", async () => {
  const session = { id: "session/one" }
  const request = vi.fn<ServerRequest>().mockResolvedValueOnce(Response.json(session))
    .mockResolvedValueOnce(new Response("offline", { status: 503 })).mockResolvedValueOnce(unreachable)
  expect(await announceSession(session.id, request)).toEqual(session)
  expect(request).toHaveBeenNthCalledWith(1, {
    method: "POST", headers: jsonHeaders, body: '{"id":"session/one"}',
  }, "/api/sessions")
  expect(await announceSession(session.id, request)).toEqual(toolError("SessionAnnouncementRefused: HTTP 503 offline"))
  expect(await announceSession(session.id, request)).toEqual(unreachable)
})

it("reads the encoded review route and posts the annotation with the latest round", async () => {
  const snapshot = { kind: "text", rounds: [{ n: 1 }, { n: 2 }] }
  const request = vi.fn<ServerRequest>().mockResolvedValueOnce(Response.json(snapshot))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response(null, { status: 404 })).mockResolvedValueOnce(unreachable)
  const annotate = () => annotateReview(reviewChangeRequest([], request), annotation)
  expect(await annotate()).toEqual({ content: [{ type: "text", text: "Megjegyzés mentve." }] })
  expect(request.mock.calls.slice(0, 2)).toEqual([
    [{ method: "GET" }, "/api/reviews/review%2Fone"],
    [{ method: "POST", headers: jsonHeaders, body: '{"round":2,"marks":[],"comment":"Reply"}' }, "/api/reviews/review%2Fone/annotation"],
  ])
  await expect(annotate()).rejects.toThrow("review/one: ismeretlen tétel.")
  await expect(annotate()).rejects.toThrow("ServerUnreachable:")
  expect(request).toHaveBeenCalledTimes(4)
})

it("PATCHes the encoded submission route and preserves validation, HTTP and request errors", async () => {
  const request = vi.fn<ServerRequest>().mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(unreachable)
  expect(await assignSubmission({ ...assignment, session_id: "" }, request))
    .toEqual(toolError("sub/one?: munkamenet vagy issue megadása kötelező."))
  expect(request).not.toHaveBeenCalled()
  expect(await assignSubmission(assignment, request)).toEqual({ content: [{ type: "text", text: "Hozzárendelve." }] })
  expect(request).toHaveBeenNthCalledWith(1, {
    method: "PATCH", headers: jsonHeaders, body: '{"sessionId":"session-one"}',
  }, "/api/submissions/sub%2Fone%3F/assignment")
  expect(await assignSubmission(assignment, request)).toEqual(toolError("sub/one?: a beküldés nem található."))
  expect(await assignSubmission(assignment, request)).toEqual(toolError("sub/one?: HTTP 503."))
  expect(await assignSubmission(assignment, request)).toEqual(unreachable)
})

it("serializes the decision filters onto the route and forwards the response or request error", async () => {
  const ok = Response.json({ decisions: [] })
  const failure = new Response(null, { status: 500 })
  const request = vi.fn<ServerRequest>().mockResolvedValueOnce(ok)
    .mockResolvedValueOnce(failure).mockResolvedValueOnce(unreachable)
  const from = "2026-01-03T13:00:00+01:00"
  const to = "2026-01-03T12:00:00Z"
  expect(await queryDecisions([], { text: "Ár + &", issue: "SHOP/1", outcome: "rejected", period: { from, to } }, request))
    .toBe(ok)
  expect(await queryDecisions([], {}, request)).toBe(failure)
  expect(await queryDecisions([], { text: "", period: { to } }, request)).toEqual(unreachable)
  expect(request.mock.calls).toEqual([
    [{ method: "GET" }, "/api/decisions?text=%C3%81r+%2B+%26&issue=SHOP%2F1&outcome=rejected&from=2026-01-03T13%3A00%3A00%2B01%3A00&to=2026-01-03T12%3A00%3A00Z"],
    [{ method: "GET" }, "/api/decisions"],
    [{ method: "GET" }, "/api/decisions?text=&to=2026-01-03T12%3A00%3A00Z"],
  ])
})

const redirects = [
  { caller: "tasks", path: taskPath, run: (request: ServerRequest) => taskRequest(taskPath, undefined, request) },
  { caller: "session", path: "/api/sessions", run: (request: ServerRequest) => announceSession("session", request) },
  { caller: "annotation", path: "/api/reviews/review%2Fone", run: (request: ServerRequest) => annotateReview(reviewChangeRequest([], request), annotation) },
  { caller: "assignment", path: "/api/submissions/sub%2Fone%3F/assignment", run: (request: ServerRequest) => assignSubmission(assignment, request) },
  { caller: "decisions", path: "/api/decisions?text=one", run: (request: ServerRequest) => queryDecisions([], { text: "one" }, request) },
]

it.each(redirects)("refuses an HTTP redirect for $caller before reaching its target", async ({ path, run }) => {
  const received: string[] = []
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const { pathname, search } = new URL(request.url)
      received.push(pathname + search)
      return pathname === "/target"
        ? new Response(null, { status: 204 })
        : new Response(null, { status: 307, headers: { location: "/target" } })
    },
  })
  onTestFinished(() => server.stop(true))
  const request = configureServer(["--server", new URL("/base", server.url).href])
  const result = await run(request).catch((cause: unknown) => cause)
  if (result instanceof Error) {
    expect(result.message).toContain("ServerUnreachable:")
  } else {
    expect(Schema.decodeUnknownSync(ToolError)(result).content[0].text).toContain("ServerUnreachable:")
  }
  expect(received).toEqual([path])
})
