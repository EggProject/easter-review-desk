import { OptionsEvents } from "@easter-review-desk/extension-options/options"
import { serverOrigin } from "@easter-review-desk/extension-sign-in/server-address"
import { Effect, Schema } from "effect"
import { Command, UiSchema } from "effect/ui"

export const ConnectionMessage = UiSchema.TaggedEnum({
  Requested: { event: OptionsEvents },
  Completed: { address: Schema.String, signIn: Schema.Boolean, valid: Schema.Boolean },
})

export class CheckConnection extends Command.Service<CheckConnection>()("fixtures/CheckConnection", {
  args: { address: Schema.String, signIn: Schema.Boolean, protocols: Schema.Array(Schema.String) },
  success: ConnectionMessage,
}) {
  static readonly local = this.toLayer(({ address, signIn, protocols }) =>
    Effect.succeed(ConnectionMessage.Completed({
      address,
      signIn,
      valid: serverOrigin(address.trim(), protocols) !== undefined,
    })))
}
