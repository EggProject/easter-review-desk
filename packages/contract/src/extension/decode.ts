import { Schema } from "effect"
import { captureReply } from "./reply.ts"
import { captureRequest } from "./request.ts"

const parseOptions = { onExcessProperty: "error" } as const

const decoder = <S extends Schema.Constraint>(message: S) =>
  Schema.decodeUnknownEffect(message, parseOptions)

export const decodeAppRequest = decoder(captureRequest)
export const decodeRuntimeRequest = decoder(captureRequest)
export const decodeAppReply = decoder(captureReply)
export const decodeRuntimeReply = decoder(captureReply)
