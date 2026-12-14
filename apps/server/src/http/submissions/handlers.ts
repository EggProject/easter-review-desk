import type { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { SubmissionsGroup } from "@easter-review-desk-mcp/contract/http/submissions/group"
import { Effect } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import type { CommittedEvent } from "../../events/live.ts"
import { assignSubmission } from "../../submissions/assign.ts"
import { saveSubmission } from "../../submissions/save.ts"
import { publishAfterCommit } from "../events/post-commit.ts"

const api = HttpApi.make("review-desk").add(SubmissionsGroup)
const event = (submission: Submission) => Effect.succeed<CommittedEvent>({ kind: "submission", submission })

export const submissionHandlers = (folder: string) => HttpApiBuilder.group(api, "submissions", (group) => group
  .handle("submit", ({ payload }) => publishAfterCommit(saveSubmission(folder, payload), event).pipe(
    Effect.catchTag("SubmissionRefusal", ({ status, message }) =>
      Effect.succeed(HttpServerResponse.jsonUnsafe({ message }, { status }))),
    Effect.orDie,
  ))
  .handle("assign", ({ params, payload }) => publishAfterCommit(assignSubmission(params.submissionId, payload), event).pipe(
    Effect.catchTag("SubmissionRefusal", ({ status, message }) =>
      Effect.succeed(HttpServerResponse.jsonUnsafe({ message }, { status }))),
  )))
