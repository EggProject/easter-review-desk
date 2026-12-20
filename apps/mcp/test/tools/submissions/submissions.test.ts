import { removePicture } from "../remove-picture.ts"
import { readFile } from "node:fs/promises"
import { isAbsolute } from "node:path"
import { mcpParseOptions, tools } from "@easter-review-desk-mcp/contract/mcp/tools"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { savedTargets, targets } from "./seed.ts"
import { withSubmissionServer } from "./server.ts"
import { toolBody, withWire } from "./wire.ts"

const decodeList = Schema.decodeUnknownSync(tools.submissions_list.result, mcpParseOptions)
const decodeAck = Schema.decodeUnknownSync(tools.submission_assign.result, mcpParseOptions)
const decodeError = Schema.decodeUnknownSync(tools.submission_assign.error, mcpParseOptions)
const acknowledgment = { content: [{ type: "text", text: "Hozzárendelve." }] }
const ids = (rows: readonly { id: string }[]) => rows.map(({ id }) => id)

it.live("lists exactly the three unassigned submissions with original metadata, notes and local picture bytes", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) =>
    withSubmissionServer(folder, "unassigned", (address, fixtures) => Effect.promise(() =>
      withWire(address, folder, async (call, listTools) => {
        expect(await listTools()).toMatchObject({ result: { tools: [
          { name: "submissions_list" }, { name: "submission_assign" },
        ] } })
        const { content, structuredContent: { submissions } } = decodeList(await toolBody(call, "submissions_list", {}))
        expect(content).toEqual([])
        expect(ids(submissions)).toEqual(["sub-a", "sub-b", "sub-c"])
        expect(await Promise.all(submissions.map(async ({ marks, ...row }) => ({
          ...row,
          marks: await Promise.all(marks.map(async ({ note, color, picture: { src } }) => {
            expect(isAbsolute(src)).toBe(true)
            return { note, color, bytes: await readFile(src) }
          })),
        })))).toStrictEqual(fixtures.map(({ marks, ...row }) => ({
          ...row,
          marks: marks.map(({ note, color, picture: { src } }) => ({
            note, color, bytes: Buffer.from(src.slice("data:image/png;base64,".length), "base64"),
          })),
        })))
      }))))))

it.live("keeps all three submissions in the unfiltered list after assigning both targets", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) =>
    withSubmissionServer(folder, "unassigned", (address) => Effect.promise(() =>
      withWire(address, folder, async (call) => {
        const list = async (filters: typeof tools.submissions_list.input.Type) =>
          decodeList(await toolBody(call, "submissions_list", filters)).structuredContent.submissions
        expect(ids(await list({}))).toEqual(["sub-a", "sub-b", "sub-c"])
        expect(decodeAck(await toolBody(call, "submission_assign", { submission_id: "sub-a", ...targets })))
          .toEqual(acknowledgment)
        const unfiltered = await list({})
        expect(ids(unfiltered)).toEqual(["sub-a", "sub-b", "sub-c"])
        expect(unfiltered[0]).toMatchObject({ id: "sub-a", ...savedTargets })
        for (const filters of [{ issue: targets.issue }, { session_id: targets.session_id }]) {
          const matches = await list(filters)
          expect(ids(matches)).toEqual(["sub-a"])
          expect(matches[0]).toMatchObject({ id: "sub-a", ...savedTargets })
        }
      }))))))

it.live("returns the exact issue, session, intersection and empty intersection matches with controls", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) =>
    withSubmissionServer(folder, "controls", (address) => Effect.promise(() =>
      withWire(address, folder, async (call) => {
        const list = async (filters: typeof tools.submissions_list.input.Type) =>
          decodeList(await toolBody(call, "submissions_list", filters)).structuredContent.submissions
        expect(decodeAck(await toolBody(call, "submission_assign", { submission_id: "sub-a", ...targets })))
          .toEqual(acknowledgment)
        const byIssue = await list({ issue: targets.issue })
        const bySession = await list({ session_id: targets.session_id })
        expect(ids(byIssue)).toEqual(["sub-a", "sub-issue"])
        expect(ids(bySession)).toEqual(["sub-a", "sub-session"])
        for (const [first] of [byIssue, bySession]) expect(first).toMatchObject(savedTargets)
        expect(ids(await list(targets))).toEqual(["sub-a"])
        expect(ids(await list({ issue: "SHOP-999", session_id: targets.session_id }))).toEqual([])
      }))))))

it.live("stores single targets, replaces an existing assignment and refuses empty and unknown assignments", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) =>
    withSubmissionServer(folder, "unassigned", (address) => Effect.promise(() =>
      withWire(address, folder, async (call) => {
        const assign = (args: Record<string, unknown>) => toolBody(call, "submission_assign", args)
        const list = async (filters: typeof tools.submissions_list.input.Type) =>
          decodeList(await toolBody(call, "submissions_list", filters)).structuredContent.submissions
        expect(decodeAck(await assign({ submission_id: "sub-a", ...targets }))).toEqual(acknowledgment)
        expect(decodeError(await assign({ submission_id: "sub-a", session_id: "", issue: "" }))).toEqual({
          content: [{ type: "text", text: "sub-a: munkamenet vagy issue megadása kötelező." }], isError: true,
        })
        const [original] = await list(targets)
        expect(original).toMatchObject({ id: "sub-a", ...savedTargets })
        expect(decodeError(await assign({ submission_id: "sub-missing", ...targets }))).toEqual({
          content: [{ type: "text", text: "sub-missing: a beküldés nem található." }], isError: true,
        })
        expect(await call("submission_assign", { submission_id: "sub-a" })).toMatchObject({
          error: { code: -32602, message: "Invalid submission_assign argument: session_id" },
        })
        expect(await call("submissions_list", { session_id: 42 })).toMatchObject({
          error: { code: -32602, message: "Invalid submissions_list argument: session_id" },
        })
        expect(decodeAck(await assign({ submission_id: "sub-b", session_id: targets.session_id, issue: "" }))).toEqual(acknowledgment)
        expect(decodeAck(await assign({ submission_id: "sub-c", session_id: "", issue: targets.issue }))).toEqual(acknowledgment)
        const [, sessionOnly] = await list({ session_id: targets.session_id })
        const [, issueOnly] = await list({ issue: targets.issue })
        expect(sessionOnly).toMatchObject({ id: "sub-b", sessionId: targets.session_id })
        expect(sessionOnly).not.toHaveProperty("issueKey")
        expect(issueOnly).toMatchObject({ id: "sub-c", issueKey: targets.issue })
        expect(issueOnly).not.toHaveProperty("sessionId")
        const issue = "Kosár árfeliratának javítása"
        expect(decodeAck(await assign({ submission_id: "sub-b", issue }))).toEqual(acknowledgment)
        const reassigned = await list({ issue })
        expect(ids(reassigned)).toEqual(["sub-b"])
        expect(reassigned[0]).toMatchObject({ id: "sub-b", issueKey: issue })
        expect(reassigned[0]).not.toHaveProperty("sessionId")
        expect(ids(await list({ session_id: targets.session_id }))).toEqual(["sub-a"])
      }))))))

it.live("fails the entire list when a stored picture is missing", () =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) =>
    withSubmissionServer(folder, "unassigned", (address) => Effect.promise(async () => {
      await removePicture(folder, "sub-c/2.png")
      await withWire(address, folder, async (call) => {
        expect(decodeError(await toolBody(call, "submissions_list", {}))).toEqual({
          content: [{ type: "text", text: "/api/media/sub-c%2F2.png: a kivágott kép nem olvasható. HTTP 404." }],
          isError: true,
        })
      })
    })))))
