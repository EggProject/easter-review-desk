import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import type { ReviewStatus } from "@easter-review-desk-mcp/contract/domain/review"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { toolError, withChangesServer, withStdio } from "./fixture.ts"
import { decide, readSnapshot } from "./seed.ts"
import { uploadText } from "./uploads.ts"

const statuses = ["waiting-user", "waiting-agent", "decided", "superseded"] as const satisfies readonly ReviewStatus[]
const id = "review-text"
const comment = "Miért került lejjebb?"

it.live.each(statuses)("saves a comment without opening a round on a %s review", (status) =>
  withChangesServer(({ request, address }) => Effect.gen(function* () {
    yield* uploadText(request, id)
    if (status === "waiting-agent") yield* decide(request, id, { outcome: "rejected", note: "A szöveg túl hosszú." })
    if (status === "decided") yield* decide(request, id, { outcome: "accepted", note: "" })
    if (status === "superseded") {
      const response = yield* request(reviewsRoutes.withdraw.replace(":reviewId", encodeURIComponent(id)), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: "A terv megváltozott." }),
      })
      expect(response.status).toBe(200)
    }
    const before = yield* readSnapshot(request, id)
    expect(before.status).toBe(status)
    yield* Effect.promise(() => withStdio(address, async (call) => {
      expect(await call("review_annotate", { review_id: id, comment })).toStrictEqual({
        content: [{ type: "text", text: "Megjegyzés mentve." }],
      })
      if (status === "waiting-user") return
      expect(toolError(await call("review_annotate", {
        review_id: id, markers: [{ n: 1, note: "Röviden.", passage: { side: "before", quote: "Kosár" } }],
      })).content[0].text).toBe(`${id} jelölés vagy megjegyzés: a tétel már nem várakozik.`)
    }))
    const after = yield* readSnapshot(request, id)
    expect(after.comments).toHaveLength(1)
    expect(after.comments[0]).toMatchObject({ author: "agent", text: comment })
    expect({ ...after, comments: [] }).toStrictEqual(before)
  })))
