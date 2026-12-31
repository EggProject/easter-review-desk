import { execFileSync } from "node:child_process"
import { client } from "../../browser/assembled-mcp/client.ts"
import { login } from "../../../../scripts/browser/accounts.mts"
import { authenticate, deskFetch } from "@easter-review-desk/browser-harness/browser/login"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { options } from "../../browser/product-docs/config.ts"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { UploadResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { ReviewGetResult } from "@easter-review-desk/mcp-contract/review-get"
import { WorkingTask, TasksGetResponse } from "@easter-review-desk/mcp-contract/tasks"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { body } from "@easter-review-desk/test-fixtures/server/mcp/integration/wire"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { html, member, meta, multipart } from "./examples.ts"

const tools = Schema.Struct({
  tools: Schema.Array(Schema.Struct({ name: Schema.String })),
  nextCursor: Schema.optionalKey(Schema.String),
})
const media = Schema.fromJsonString(Schema.Struct({
  files: Schema.Tuple([Schema.Struct({ name: Schema.String, path: Schema.String, hash: Schema.String })]),
}))
const sha = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex")

async function upload(folder: string, url: string) {
  const response = await deskFetch(url + reviewsRoutes.upload + "/", {
    method: "POST", headers: { "x-review-desk": "1" }, body: await multipart(folder),
  })
  const raw: unknown = await response.json()
  console.log("POST", response.url, response.status, JSON.stringify(meta), JSON.stringify(html), raw)
  expect(response.status).toBe(200)
  const { reviewId, ...answer } = Schema.decodeUnknownSync(UploadResponse)(raw)
  expect(reviewId).not.toBe("")
  expect(answer).toStrictEqual({ round: 1, warnings: [], earlierDecisions: [] })
  return reviewId
}

it.live.skipIf(!options.enabled)("walkthrough", ({ signal }) =>
  Effect.scoped(Effect.gen(function* () {
    const browser = yield* Effect.promise(() => import("../../browser/product-docs/walkthrough.ts"))
    const { openEvents } = yield* Effect.promise(() => import("../../browser/live-page-submit/event-log.ts"))
    const folder = yield* tempFolder
    const profile = join(folder, "chrome")
    const context = yield* Effect.acquireRelease(Effect.promise(() => browser.launch(profile)),
      chrome => Effect.promise(() => chrome.close()))
    const page = context.pages()[0]
    if (!page) throw new Error("Missing browser page")
    const id = yield* Effect.promise(() => browser.install(page, profile, signal))
    const args = ["apps/server/dist/runtime/main.js", folder]
    const server = yield* Effect.acquireRelease(Effect.promise(() => startService("apps/server/test/runtime/test-entry.ts", args)),
      service => Effect.promise(() => service.stop()))
    const { url } = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.Literal("http://127.0.0.1:3000") }))(server.line)
    console.log("bun apps/server/test/runtime/test-entry.ts", ...args, url)
    yield* Effect.acquireRelease(Effect.promise(() => login(folder, url)), release => Effect.sync(release))
    yield* Effect.promise(() => authenticate(context, url))
    const log = yield* Effect.acquireRelease(Effect.promise(() => openEvents(url)), stream => Effect.promise(() => stream.close()))
    const reviewId = yield* Effect.promise(() => upload(folder, url))
    const read = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
      directory: Schema.NonEmptyString, intake: Schema.Struct({ media, decision_id: Schema.NullOr(Schema.String) }),
    })))
    const intake = () => read(execFileSync("bun", ["apps/server/test/runtime/read-intake.ts", folder, reviewId], {
      cwd: new URL("../../../../", import.meta.url), encoding: "utf8",
    }))
    const { directory, intake: { media: { files: [file] } } } = intake()
    expect(file.path).toBe(member)
    const persisted = yield* Effect.promise(() => readFile(join(folder, directory, file.name)))
    expect(file.hash).toBe(sha(html))
    expect(sha(persisted)).toBe(file.hash)
    console.log("storage SHA-256", { member: sha(html), stored: file.hash, persisted: sha(persisted) })
    yield* Effect.promise(() => client(folder, url)(meta.sessionId, async rpc => {
      console.log("MCP", url + "/mcp")
      body(await rpc("server/discover"))
      const names: string[] = []
      let cursor: string | undefined
      do {
        const listed = Schema.decodeUnknownSync(tools)(body(await rpc("tools/list", cursor ? { cursor } : {})))
        names.push(...listed.tools.map(tool => tool.name))
        cursor = listed.nextCursor
      } while (cursor)
      console.log("tools/list", names)
      expect(names.sort()).toStrictEqual(["decisions_search", "review_annotate", "review_follow",
        "review_get", "review_send", "review_withdraw", "session_open", "submission_assign", "submissions_list"])
      const call = async (name: string) => body(await rpc("tools/call", { name, arguments: { review_id: reviewId } }))
      const item = Schema.decodeUnknownSync(ReviewGetResult)(await call("review_get"))
      expect(item.structuredContent).toEqual({ status: "waiting-user", comments: [] })
      console.log("review_get", reviewId, item.structuredContent)
      const { taskId } = Schema.decodeUnknownSync(WorkingTask)(await call("review_follow"))
      const tab = await browser.review(page, url, id, reviewId)
      const decision = await page.request.post(url + reviewsRoutes.decide.replace(":reviewId", encodeURIComponent(reviewId)), {
        data: { outcome: "accepted-with-changes", note: "A gomb feliratát pontosítsuk." },
      })
      expect(decision.status()).toBe(200)
      const result = Schema.decodeUnknownSync(TasksGetResponse)((await rpc("tasks/get", { taskId })).raw).result
      if (result.status !== "completed") throw new Error("Unfinished follow task")
      const saved = result.result.structuredContent
      if (!("decisionId" in saved)) throw new Error("Missing saved decision")
      expect(saved.decisionId).toBe(intake().intake.decision_id)
      const [mark] = saved.markers
      if (!mark || !("picture" in mark)) throw new Error("Missing HTML mark picture")
      const event = log.events.find(entry => entry.kind === "mark")
      if (!event?.mark.picture) throw new Error("Missing mark event picture")
      const image = await page.request.get(new URL(event.mark.picture.src, url).href)
      expect(image.ok()).toBe(true)
      expect(sha(Buffer.from(await (await fetch(mark.picture.src)).arrayBuffer()))).toBe(sha(await image.body()))
      console.log("tasks/get", taskId, JSON.stringify(saved))
      await browser.submissions(page, tab, url, id, signal)
      console.log("/api/events", log.events.map(event => event.kind))
    }))
  })))
