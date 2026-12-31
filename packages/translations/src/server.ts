import type { Refused, ReviewNotFound } from "@easter-review-desk/http-contract/reviews/responses"
import type { SubmissionInputRefused } from "@easter-review-desk/http-contract/submissions/responses"
import type { TFunction } from "./translations.ts"

const refused = {
  kind: (t) => t("server.refused.kind"),
  option: (t) => t("server.refused.option"),
  note: (t) => t("server.refused.note"),
  status: (t) => t("server.refused.status"),
  reason: (t) => t("server.refused.reason"),
  author: (t) => t("server.refused.author"),
  unreviewed: (t) => t("server.refused.unreviewed"),
  round: (t) => t("server.refused.round"),
  number: (t) => t("server.refused.number"),
} satisfies Record<Refused["reason"], (t: TFunction) => string>

const submission = {
  "missing-or-invalid-screenshot": (t) => t("server.submission.screenshot"),
  "empty-assignment-target": (t) => t("server.submission.target"),
} satisfies Record<SubmissionInputRefused["reason"], (t: TFunction) => string>

export type ServerFailure =
  | Pick<Refused, "_tag" | "reason">
  | Pick<SubmissionInputRefused, "_tag" | "reason">
  | Pick<ReviewNotFound, "_tag">
  | { _tag: "InvalidResponse" }
  | { _tag: "RequestFailed"; status: number }
  | { _tag: "Unavailable" }

export function serverText(t: TFunction, failure: ServerFailure): string {
  switch (failure._tag) {
    case "Refused": return refused[failure.reason](t)
    case "SubmissionInputRefused": return submission[failure.reason](t)
    case "ReviewNotFound": return t("server.reviewNotFound")
    case "InvalidResponse": return t("server.invalidResponse")
    case "RequestFailed": return t("server.requestFailed", { status: failure.status })
    case "Unavailable": return t("server.unavailable")
  }
}
