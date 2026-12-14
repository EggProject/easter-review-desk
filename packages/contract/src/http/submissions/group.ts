import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api"
import { Submission } from "../../domain/submission.ts"
import { AssignmentRequest, SubmissionParams, SubmitRequest } from "./requests.ts"
import { SubmissionAssignmentRefusedResponse, SubmissionInputRefusedResponse } from "./responses.ts"

export const SubmissionsGroup = HttpApiGroup.make("submissions").add(
  HttpApiEndpoint.post("submit", "/", {
    payload: SubmitRequest,
    success: Submission,
    error: SubmissionInputRefusedResponse,
  }),
  HttpApiEndpoint.patch("assign", "/:submissionId/assignment", {
    params: SubmissionParams,
    payload: AssignmentRequest,
    success: Submission,
    error: [SubmissionInputRefusedResponse, HttpApiError.NotFound, SubmissionAssignmentRefusedResponse],
  }),
).prefix("/api/submissions")
