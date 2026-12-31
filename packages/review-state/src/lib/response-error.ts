import { Refused, ReviewNotFound } from "@easter-review-desk/http-contract/reviews/responses"
import { SubmissionInputRefused } from "@easter-review-desk/http-contract/submissions/responses"
import type { ServerFailure } from "@easter-review-desk/translations/server"
import { Option, Schema } from "effect"

const decodeFailure = Schema.decodeUnknownOption(Schema.fromJsonString(
  Schema.Union([Refused, ReviewNotFound, SubmissionInputRefused])
))

export class ResponseError extends Error {
  constructor(readonly failure: ServerFailure) {
    super(failure._tag)
  }
}

export async function responseError(response: Response) {
  const decoded = decodeFailure(await response.text())
  return new ResponseError(Option.isSome(decoded)
    ? decoded.value
    : { _tag: "RequestFailed", status: response.status })
}

export function failureOf(error: unknown): ServerFailure {
  if (error instanceof ResponseError) return error.failure
  if (error instanceof Refused || error instanceof ReviewNotFound || error instanceof SubmissionInputRefused) return error
  if (error instanceof SyntaxError || Schema.isSchemaError(error)) return { _tag: "InvalidResponse" }
  return { _tag: "Unavailable" }
}
