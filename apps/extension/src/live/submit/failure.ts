import type { ServerFailure } from "@easter-review-desk/translations/server"

export type DeskFailure =
  | Extract<ServerFailure, { _tag: "SubmissionInputRefused" | "RequestFailed" | "InvalidResponse" }>
  | { _tag: "MissingDeskAddress" }
  | { _tag: "InvalidDeskAddress" }
  | { _tag: "UnreadableSettings" }
  | { _tag: "ConnectionChanged" }
  | { _tag: "ServerUnavailable" }
  | { _tag: "UnreadableResponse" }
  | { _tag: "SubmissionFailed"; status: number }
  | { _tag: "StreamUnavailable" }
  | { _tag: "StreamInterrupted" }
  | { _tag: "MissingSnapshot" }
  | { _tag: "Unauthorized" }
  | { _tag: "StreamFailed"; status: number }
