import { submissionsRoutes } from "@easter-review-desk/contract/http/submissions/group"
import { Submission } from "@easter-review-desk/contract/domain/submission"
import type { SubmitRequest } from "@easter-review-desk/contract/http/submissions/requests"
import { SubmissionInputRefused } from "@easter-review-desk/contract/http/submissions/responses"
import { Option, Schema } from "effect"
import type { ServerAddressStorage } from "../../config/server-address.ts"
import { deskEndpoint } from "./desk-url.ts"
import type { DeskFailure } from "./failure.ts"

const decodeSubmission = Schema.decodeUnknownSync(Schema.fromJsonString(Submission))
const decodeRefusal = Schema.decodeUnknownOption(Schema.fromJsonString(SubmissionInputRefused))
export const connectionChanged = { _tag: "ConnectionChanged" } as const

export type SubmitOutcome =
  | { readonly ok: true; readonly submission: Submission; readonly submissionsUrl: string }
  | { readonly ok: false; readonly failure: DeskFailure }

export async function submitToDesk(
  storage: Pick<ServerAddressStorage, "get">,
  request: typeof SubmitRequest.Type,
  fetchImpl: typeof fetch = fetch,
  canSend?: () => boolean,
): Promise<SubmitOutcome> {
  const endpoint = await deskEndpoint(storage, `${submissionsRoutes.submit}/`)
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

  const refusal = decodeRefusal(text)
  if (Option.isSome(refusal)) {
    const { _tag, reason } = refusal.value
    return { ok: false, failure: { _tag, reason } }
  }
  return {
    ok: false,
    failure: { _tag: text === "" ? "SubmissionFailed" : "RequestFailed", status: response.status },
  }
}
