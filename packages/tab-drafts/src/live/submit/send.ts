import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import type { SubmitRequest } from "@easter-review-desk/http-contract/submissions/requests"
import { connectionChanged, submissionFailure } from "./failure.ts"
import { Schema } from "effect"
import type { DeskConnection } from "@easter-review-desk/extension-sign-in/extension-sign-in"
import { deskEndpoint } from "@easter-review-desk/extension-sign-in/desk-url"
import type { DeskFailure } from "@easter-review-desk/extension-sign-in/desk-failure"

const decodeSubmission = Schema.decodeUnknownSync(Schema.fromJsonString(Submission))

export type SubmitOutcome =
  | { readonly ok: true; readonly submission: Submission; readonly submissionsUrl: string }
  | { readonly ok: false; readonly failure: DeskFailure }

export async function submitToDesk(
  connection: DeskConnection,
  request: typeof SubmitRequest.Type,
  fetchImpl: typeof fetch = fetch,
  canSend?: () => boolean,
): Promise<SubmitOutcome> {
  const endpoint = await deskEndpoint(connection, `${submissionsRoutes.submit}/`)
  // Both storage reads can outlive the connection that supplied the assignment targets.
  if (canSend && !canSend()) return { ok: false, failure: connectionChanged }
  if ("failure" in endpoint) return { ok: false, failure: endpoint.failure }

  let response: Response
  try {
    response = await fetchImpl(endpoint.url, {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      headers: { ...endpoint.headers, "content-type": "application/json" },
      body: JSON.stringify(request),
    })
  } catch {
    return { ok: false, failure: { _tag: "ServerUnavailable" } }
  }

  let text: string
  try {
    text = await response.text()
  } catch {
    return { ok: false, failure: { _tag: "UnreadableResponse" } }
  }

  if (response.ok) {
    try {
      return {
        ok: true,
        submission: decodeSubmission(text),
        submissionsUrl: new URL("/?screen=submissions", endpoint.url).href,
      }
    } catch {
      return { ok: false, failure: { _tag: "InvalidResponse" } }
    }
  }

  return { ok: false, failure: submissionFailure(text, response.status) }
}
