import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Session } from "../../domain/session.ts"

export const SessionsGroup = HttpApiGroup.make("sessions").add(
  HttpApiEndpoint.post("announce", "/", { payload: Session, success: Session }),
  HttpApiEndpoint.get("read", "/:sessionId", { params: Schema.Struct({ sessionId: Schema.NonEmptyString }), success: Session }),
).prefix("/api/sessions")
