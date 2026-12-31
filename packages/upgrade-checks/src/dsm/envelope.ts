import { Schema } from "effect"

// Every DSM Web API answer: success, the data of a successful call or the code of a failed one.
export const Envelope = Schema.Struct({
  success: Schema.Boolean,
  data: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Struct({ code: Schema.Number })),
})
export type Envelope = typeof Envelope.Type
export const decodeEnvelope = Schema.decodeUnknownEffect(Envelope)

// The documented and observed DSM codes the installer reacts to.
export const dsmCodes = {
  badCredentials: 400,
  otpRequired: [403, 406],
  badOtp: 404,
  blocked: 407,
  expiredSession: [106, 107, 119],
  busy: 117,
  noSuchFile: 408,
  alreadyStopped: 1202,
}
