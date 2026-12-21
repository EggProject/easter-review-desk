import { keyHeaders } from "../../config/key.ts"
import { submissionsRoutes } from "@easter-review-desk/contract/http/submissions/group"
import { Submission } from "@easter-review-desk/contract/domain/submission"
import type { SubmitRequest } from "@easter-review-desk/contract/http/submissions/requests"
import { SubmissionInputRefused } from "@easter-review-desk/contract/http/submissions/responses"
import { Option, Schema } from "effect"
import type { ServerAddressStorage } from "../../config/server-address.ts"
import { deskEndpoint, unavailableDeskAddress } from "./desk-url.ts"

const decodeSubmission = Schema.decodeUnknownSync(Schema.fromJsonString(Submission))
const decodeRefusal = Schema.decodeUnknownOption(Schema.fromJsonString(SubmissionInputRefused))

export type SubmitOutcome =
  | { readonly ok: true; readonly submission: Submission }
  | { readonly ok: false; readonly message: string }

export async function submitToDesk(
  storage: Pick<ServerAddressStorage, "get">,
  request: typeof SubmitRequest.Type,
  fetchImpl: typeof fetch = fetch,
): Promise<SubmitOutcome> {
  const endpoint = await deskEndpoint(storage, `${submissionsRoutes.submit}/`)
  if (endpoint === undefined) return { ok: false, message: unavailableDeskAddress }

  let response: Response
  try {
    response = await fetchImpl(endpoint, {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      headers: { ...await keyHeaders(storage, endpoint), "content-type": "application/json" },
      body: JSON.stringify(request),
    })
  } catch {
    return { ok: false, message: "A szerver nem érhető el." }
  }

  let text: string
  try {
    text = await response.text()
  } catch {
    return { ok: false, message: "A szerver válasza nem olvasható." }
  }

  if (response.ok) {
    try {
      return { ok: true, submission: decodeSubmission(text) }
    } catch {
      return { ok: false, message: "A szerver válasza hibás." }
    }
  }

  const refusal = decodeRefusal(text)
  if (Option.isSome(refusal)) return { ok: false, message: refusal.value.message }
  return {
    ok: false,
    message: text === "" ? `A beküldés nem mentődött (HTTP ${String(response.status)}).` : text,
  }
}
