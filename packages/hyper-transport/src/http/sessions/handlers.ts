import { SessionIdRequired, SessionNotFound, SessionsGroup } from "@easter-review-desk/http-contract/sessions/group"
import { Effect } from "effect"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { readSession, saveSession } from "@easter-review-desk/storage/storage"

const api = HttpApi.make("review-desk").add(SessionsGroup)

export const sessionHandlers = HttpApiBuilder.group(api, "sessions", (group) => group
  .handle("announce", ({ payload }) => payload.id === ""
    ? new SessionIdRequired({ message: "A session ID is required." })
    : saveSession(payload.id))
  .handle("read", ({ params }) => readSession(params.sessionId).pipe(
    Effect.flatMap((session) => session === undefined
      ? new SessionNotFound({ message: "Session not found." })
      : Effect.succeed(session)),
  )))
