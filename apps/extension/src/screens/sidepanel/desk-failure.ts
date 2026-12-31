import type { TFunction } from "@easter-review-desk/translations/translations"
import { serverText } from "@easter-review-desk/translations/server"
import type { DeskFailure } from "../../live/submit/failure.ts"

export function deskFailureText(t: TFunction, failure: DeskFailure): string {
  switch (failure._tag) {
    case "SubmissionInputRefused":
    case "RequestFailed":
    case "InvalidResponse": return serverText(t, failure)
    case "MissingDeskAddress": return t("error.missingDeskAddress", { ns: "extension" })
    case "InvalidDeskAddress": return t("error.invalidDeskAddress", { ns: "extension" })
    case "UnreadableSettings": return t("error.unreadableSettings", { ns: "extension" })
    case "ConnectionChanged": return t("error.connectionChanged", { ns: "extension" })
    case "ServerUnavailable": return t("error.serverUnavailable", { ns: "extension" })
    case "UnreadableResponse": return t("error.unreadableResponse", { ns: "extension" })
    case "SubmissionFailed": return t("error.submissionFailed", { ns: "extension", status: failure.status })
    case "StreamUnavailable": return t("error.streamUnavailable", { ns: "extension" })
    case "StreamInterrupted": return t("error.streamInterrupted", { ns: "extension" })
    case "MissingSnapshot": return t("error.missingSnapshot", { ns: "extension" })
    case "Unauthorized": return t("error.unauthorized", { ns: "extension" })
    case "StreamFailed": return t("error.streamFailed", { ns: "extension", status: failure.status })
  }
}
