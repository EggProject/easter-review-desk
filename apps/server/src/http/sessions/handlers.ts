import { SessionsGroup } from "@easter-review-desk-mcp/contract/http/sessions/group"
import { Effect } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { readSession, saveSession } from "../../sessions/store.ts"

const api = HttpApi.make("review-desk").add(SessionsGroup)

export const sessionHandlers = HttpApiBuilder.group(api, "sessions", (group) => group
  .handle("announce", ({ payload }) => payload.id === ""
    ? Effect.succeed(HttpServerResponse.text("A session ID is required.", { status: 400 }))
    : saveSession(payload))
  .handle("read", ({ params }) => readSession(params.sessionId).pipe(
    Effect.map((session) => session ?? HttpServerResponse.text("Session not found.", { status: 404 })),
  )))
