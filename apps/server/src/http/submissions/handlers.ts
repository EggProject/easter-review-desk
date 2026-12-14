import type { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { SubmissionsGroup } from "@easter-review-desk-mcp/contract/http/submissions/group"
import { SubmissionAssignmentRefused, SubmissionInputRefused } from "@easter-review-desk-mcp/contract/http/submissions/responses"
import { Effect } from "effect"
import { HttpApi, HttpApiBuilder, HttpApiError } from "effect/http-api"
import type { CommittedEvent } from "../../events/live.ts"
import { assignSubmission } from "../../submissions/assign.ts"
import { saveSubmission } from "../../submissions/save.ts"
import { publishAfterCommit } from "../events/post-commit.ts"

const api = HttpApi.make("review-desk").add(SubmissionsGroup)
const event = (submission: Submission) => Effect.succeed<CommittedEvent>({ kind: "submission", submission })

export const submissionHandlers = (folder: string) => HttpApiBuilder.group(api, "submissions", (group) => group
  .handle("submit", ({ payload }) => publishAfterCommit(saveSubmission(folder, payload), event).pipe(
    Effect.catchTags({
      SubmissionRefusal: ({ reason, message }) => new SubmissionInputRefused({ reason, message }),
      PlatformError: Effect.die,
    }),
  ))
  .handle("assign", ({ params, payload }) => publishAfterCommit(assignSubmission(params.submissionId, payload), event).pipe(
    Effect.catchTags({
      SubmissionRefusal: ({ reason, message }) => new SubmissionInputRefused({ reason, message }),
      SubmissionAssignmentRefusal: ({ reason, message }) => reason === "not-found"
        ? new HttpApiError.NotFound()
        : new SubmissionAssignmentRefused({ reason, message }),
    }),
  )))
