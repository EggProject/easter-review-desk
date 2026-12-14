import { Schema } from "effect"
import { captureReply } from "./reply.ts"
import { captureRequest } from "./request.ts"

export const decodeAppRequest = Schema.decodeUnknownEffect(captureRequest)
export const decodeRuntimeRequest = Schema.decodeUnknownEffect(captureRequest)
export const decodeAppReply = Schema.decodeUnknownEffect(captureReply)
export const decodeRuntimeReply = Schema.decodeUnknownEffect(captureReply)
