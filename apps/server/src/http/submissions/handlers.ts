import type { Submission } from "@easter-review-desk/contract/domain/submission"
import { SubmissionsGroup } from "@easter-review-desk/contract/http/submissions/group"
import { SubmissionInputRefused } from "@easter-review-desk/contract/http/submissions/responses"
import { Effect } from "effect"
import { HttpApi, HttpApiBuilder, HttpApiError } from "effect/http-api"
import { type CommittedEvent, LiveEvents } from "../../events/live.ts"
import { assignSubmission } from "../../submissions/assign.ts"
import { prepareSubmission } from "../../submissions/save.ts"
import { publishAfterCommit } from "../events/post-commit.ts"

const api = HttpApi.make("review-desk").add(SubmissionsGroup)
const event = (submission: Submission) => Effect.succeed<CommittedEvent>({ kind: "submission", submission })

export const submissionHandlers = (folder: string) => HttpApiBuilder.group(api, "submissions", (group) => group
  .handle("submit", ({ payload }) => Effect.gen(function* () {
    const { prepare } = yield* LiveEvents
    const write = yield* prepare(prepareSubmission(folder, payload))
    return yield* publishAfterCommit(write, event)
  }).pipe(
    // The scope holds the staged pictures until the write has published them.
    Effect.scoped,
    Effect.catchTags({
      SubmissionRefusal: ({ reason, message }) => new SubmissionInputRefused({ reason, message }),
      PlatformError: Effect.die,
    }),
  ))
  .handle("assign", ({ params, payload }) => publishAfterCommit(assignSubmission(params.submissionId, payload), event).pipe(
    Effect.catchTags({
      SubmissionRefusal: Effect.die,
      SubmissionNotFound: () => new HttpApiError.NotFound(),
    }),
  )))
