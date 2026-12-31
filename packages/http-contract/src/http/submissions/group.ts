import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import { AssignmentRequest, SubmissionParams, SubmitRequest } from "./requests.ts"
import { SubmissionInputRefusedResponse } from "./responses.ts"

export const submissionsPrefix = "/api/submissions"
export const submissionsRoutes = Object.freeze({
  submit: submissionsPrefix,
  assign: `${submissionsPrefix}/:submissionId/assignment`,
} as const)

export const SubmissionsGroup = HttpApiGroup.make("submissions").add(
  HttpApiEndpoint.post("submit", submissionsRoutes.submit, {
    payload: SubmitRequest,
    success: Submission,
    error: [SubmissionInputRefusedResponse, HttpApiError.ForbiddenNoContent],
  }),
  HttpApiEndpoint.patch("assign", submissionsRoutes.assign, {
    params: SubmissionParams,
    payload: AssignmentRequest,
    success: Submission,
    error: HttpApiError.NotFound,
  }),
)
