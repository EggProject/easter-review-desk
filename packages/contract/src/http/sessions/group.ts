import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api"

export const SessionIdentity = Schema.Record(Schema.String, Schema.Unknown).check(
  Schema.makeFilter((value) => Object.keys(value).every((key) => key === "id")),
).pipe(Schema.decodeTo(Schema.Struct({ id: Schema.String })))

export class SessionIdRequired extends Schema.TaggedError<SessionIdRequired>()("SessionIdRequired", {
  message: Schema.Literal("A session ID is required."),
}) {}

export class SessionNotFound extends Schema.TaggedError<SessionNotFound>()("SessionNotFound", {
  message: Schema.Literal("Session not found."),
}) {}

export const SessionsGroup = HttpApiGroup.make("sessions").add(
  HttpApiEndpoint.post("announce", "/", {
    payload: SessionIdentity,
    success: SessionIdentity,
    error: SessionIdRequired.pipe(HttpApiSchema.status(400)),
  }),
  HttpApiEndpoint.get("read", "/:sessionId", {
    params: Schema.Struct({ sessionId: Schema.NonEmptyString }),
    success: SessionIdentity,
    error: SessionNotFound.pipe(HttpApiSchema.status(404)),
  }),
).prefix("/api/sessions")
