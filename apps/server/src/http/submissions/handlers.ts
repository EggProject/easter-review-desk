import type { Submission } from "@easter-review-desk/domain-schemas/submission"
import { SubmissionsGroup } from "@easter-review-desk/http-contract/submissions/group"
import { SubmissionInputRefused } from "@easter-review-desk/http-contract/submissions/responses"
import { Effect } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiError } from "effect/http-api"
import { type CommittedEvent, LiveEvents } from "@easter-review-desk/event-delivery/live"
import { assignSubmission, prepareSubmission } from "@easter-review-desk/review-operations/review-operations"
import { publishAfterCommit } from "@easter-review-desk/event-delivery/event-delivery"

const api = HttpApi.make("review-desk").add(SubmissionsGroup)
const event = (submission: Submission) => Effect.succeed<CommittedEvent>({ kind: "submission", submission })

export const submissionHandlers = <R>(
  folder: string, principal: Effect.Effect<"desk" | "extension", never, R>,
) => HttpApiBuilder.group(api, "submissions", (group) => group
  .handle("submit", ({ payload }) => Effect.gen(function* () {
    const { prepare } = yield* LiveEvents
    const write = yield* prepare(prepareSubmission(folder, payload, yield* principal))
    return yield* publishAfterCommit(write, event)
  }).pipe(
    // The scope holds the staged pictures until the write has published them.
    Effect.scoped,
    Effect.catchTags({
      SubmissionRefusal: ({ reason, message }) => new SubmissionInputRefused({ reason, message }),
      SubmissionTargetDenied: () => Effect.succeed(HttpServerResponse.empty({ status: 403, headers: { "cache-control": "no-store" } })),
      PlatformError: Effect.die,
    }),
  ))
  .handle("assign", ({ params, payload }) => publishAfterCommit(assignSubmission(params.submissionId, payload), event).pipe(
    Effect.catchTags({
      SubmissionRefusal: Effect.die,
      SubmissionNotFound: () => new HttpApiError.NotFound(),
    }),
  )))
